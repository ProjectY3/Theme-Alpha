"""Explicit management commands only; scheduling is disabled."""
import argparse
import json

from .provider_collection import Collector
from .provider_config import load_config
from .validation import ByodError


def main(argv=None):
    parser=argparse.ArgumentParser()
    parser.add_argument('command',choices=('init','update','status'))
    parser.add_argument('--config',required=True)
    parser.add_argument('--rebuild',action='store_true')
    args=parser.parse_args(argv)
    try:
        collector=Collector(load_config(args.config))
        if args.command=='status':
            if args.rebuild: raise ByodError('COLLECTION_MODE')
            result=collector.status(); code=0
        else:
            snapshot=collector.run(args.command,rebuild=args.rebuild)
            result=collector.status(); code=0 if snapshot.complete else 2
        print(json.dumps(result,ensure_ascii=False,allow_nan=False))
        return code
    except ByodError as exc:
        print(json.dumps({'state':'FAILED','reason':exc.reason})); return 2


if __name__=='__main__': raise SystemExit(main())
