'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {Select} from '@base-ui/react/select';
import styles from './theme-alpha-select.module.css';

type Option = Readonly<{value:string;label:string;disabled?:boolean}>;
type Props = {
  id?:string;label:string;value:string;valueLabel?:string;
  options:readonly Option[];disabled?:boolean;loading?:boolean;
  onValueChange:(value:string)=>void;
};

/** Selection-only control; Base UI owns option navigation and portal focus order. */
export function ThemeAlphaSelect({id,label,value,valueLabel,options,disabled=false,loading=false,onValueChange}:Props){
  const generatedId=useId(),owner=id??generatedId;
  const [open,setOpen]=useState(false);
  const trigger=useRef<HTMLButtonElement|null>(null);
  const restoreFocus=useRef(false);
  const unavailable=disabled||loading;
  const [previousUnavailable,setPreviousUnavailable]=useState(unavailable);
  // Reset a dismissed menu before rendering new availability, not after an async effect.
  if(previousUnavailable!==unavailable){
    setPreviousUnavailable(unavailable);
    if(unavailable)setOpen(false);
  }
  const selected=options.find(option=>option.value===value);
  useEffect(()=>{
    if(!open)return;
    const close=()=>{
      restoreFocus.current=false;
      const active=document.activeElement;
      if(active?.closest(`[data-ta-select-owner="${owner}"]`)) (active as HTMLElement).blur();
      setOpen(false);
    };
    // A portalled list must not retain keyboard ownership after its stage scrolls away.
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.target===trigger.current&&!entry.isIntersecting))close();
    });
    if(trigger.current)observer.observe(trigger.current);
    const events=['hashchange','popstate','theme-alpha:homepage-link-focus','theme-alpha:homepage-search-focus-intent'];
    events.forEach(event=>window.addEventListener(event,close));
    return()=>{
      observer.disconnect();
      events.forEach(event=>window.removeEventListener(event,close));
    };
  },[open,owner]);
  return <div className={styles.field}>
    <label className={styles.label} htmlFor={owner}>{label}</label>
    <Select.Root value={value} open={open&&!unavailable} disabled={unavailable} modal={false}
      onOpenChange={(next,details)=>{
        restoreFocus.current=!next&&(details.reason==='escape-key'||details.reason==='item-press');
        setOpen(next&&!unavailable);
      }}
      onValueChange={next=>{
        if(unavailable||next===null||next===value||!options.some(option=>option.value===next&&!option.disabled))return;
        window.dispatchEvent(new CustomEvent('theme-alpha:select-commit',{detail:owner}));
        setOpen(false);
        onValueChange(next);
      }}>
      <Select.Trigger id={owner} ref={trigger} aria-label={label} aria-busy={loading||undefined}
        data-ta-select-owner={owner} className={styles.trigger}>
        <Select.Value>{selected?.label??valueLabel??value}</Select.Value>
        <Select.Icon className={styles.arrow}>⌄</Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={6} align="start" alignItemWithTrigger={false} collisionPadding={12} className={styles.positioner}>
          <Select.Popup data-ta-select-owner={owner} className={styles.popup}
            onKeyDownCapture={event=>{
              if(event.key!=='Tab')return;
              restoreFocus.current=false;
              event.stopPropagation();
              // Remove portal guards before native Tab/Shift+Tab walks from the trigger.
              // Do not preventDefault or choose a next control: the browser owns that order.
              flushSync(()=>setOpen(false));
              trigger.current?.focus({preventScroll:true});
            }}
            finalFocus={()=>{
              const active=document.activeElement;
              const stillOwned=active===trigger.current||Boolean(active?.closest(`[data-ta-select-owner="${owner}"]`));
              return restoreFocus.current&&stillOwned?trigger.current:false;
            }}>
            <Select.List className={styles.list}>
              {options.map(option=><Select.Item key={option.value} value={option.value} disabled={option.disabled} className={styles.option}>
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className={styles.indicator}>✓</Select.ItemIndicator>
              </Select.Item>)}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  </div>;
}
