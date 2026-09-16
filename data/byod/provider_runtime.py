"""Explicit portable provider-only read CLI; importing this module is inert."""
import argparse
import json
import ipaddress
import signal
import threading
import os
import socket

from .provider_config import load_config
from .provider_service import ProviderService, create_server
from .validation import ByodError


class _Parser(argparse.ArgumentParser):
    def error(self,message):
        # argparse's default error may echo arbitrary user paths/arguments.
        raise ValueError('INVALID_ARGUMENTS')


def _event(name,**fields):
    print(json.dumps(dict(event=name,**fields),separators=(',',':')),flush=True)


def _notify_ready():
    """Explicit systemd startup handshake; no imports/constructors call this."""
    address=os.environ.get('NOTIFY_SOCKET','')
    if (os.name!='posix' or not hasattr(socket,'AF_UNIX') or
        len(address)<2 or address[0] not in ('/','@') or '\0' in address):
        raise ValueError('INVALID_NOTIFICATION_CONTEXT')
    target='\0'+address[1:] if address.startswith('@') else address
    with socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM) as notifier:
        notifier.settimeout(5)
        if notifier.sendto(b'READY=1',target)!=7:
            raise OSError('NOTIFICATION_FAILED')


def main(argv=None):
    parser=_Parser(description='Serve an existing configured provider store read-only.')
    parser.add_argument('--config',required=True)
    parser.add_argument('--store',choices=('legacy','publication'),default='legacy')
    parser.add_argument('--host',default='127.0.0.1')
    parser.add_argument('--port',type=int,default=8225)
    parser.add_argument('--systemd-notify',action='store_true',
                        help='Explicit publication-only systemd READY notification.')
    parser.add_argument('--allow-internal',action='store_true',
                        help='Explicit private-address binding behind an operator-controlled gateway.')
    server=None;previous={};stage='CONFIG';started=False
    def stop(signum,frame):
        raise KeyboardInterrupt
    try:
        args=parser.parse_args(argv)
        if args.systemd_notify and args.store!='publication':raise ValueError('PUBLICATION_REQUIRED')
        config=load_config(args.config)  # Validate only; never create/read a generation.
        if config.serving_only and args.store!='publication':raise ValueError('PUBLICATION_REQUIRED')
        service=ProviderService(lambda:load_config(args.config),store=args.store)
        stage='BIND'
        address=ipaddress.ip_address(args.host)
        if address.is_unspecified or address.is_multicast:
            raise ValueError('EXPLICIT_UNICAST_BIND_REQUIRED')
        server=create_server(service,host=args.host,port=args.port,allow_internal=args.allow_internal)
        if args.store=='publication':
            stage='PREPARE'
            service.prepare_publication()
        stage='BIND'
        if threading.current_thread() is threading.main_thread():
            for name in ('SIGINT','SIGTERM','SIGBREAK'):
                sig=getattr(signal,name,None)
                if sig is not None:
                    previous[sig]=signal.signal(sig,stop)
        server.server_bind();server.server_activate();started=True
        if args.systemd_notify:
            stage='NOTIFY'
            _notify_ready()
        stage='SERVE'
        _event('LISTENING',host=server.server_address[0],port=server.server_address[1],
               state='READ_ONLY',data_readiness='READY' if args.store=='publication' else 'NOT_CHECKED',acquisition_on_read=False)
        server.serve_forever(poll_interval=.25)
        return 0
    except KeyboardInterrupt:
        return 0
    except (ByodError,OSError,ValueError,TypeError,AttributeError):
        _event('FAILED',stage=stage,reason=('INVALID_CONFIG_OR_ARGUMENTS' if stage=='CONFIG' else
               'PUBLICATION_PREPARATION_FAILED' if stage=='PREPARE' else 'BIND_OR_SERVE_FAILED'))
        return 2
    finally:
        if server is not None:server.server_close()
        for sig,handler in previous.items():signal.signal(sig,handler)
        if started:_event('STOPPED',state='CLOSED')


if __name__=='__main__':
    raise SystemExit(main())
