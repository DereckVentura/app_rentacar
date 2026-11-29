'use client';
import {useEffect,useRef,type ReactNode} from 'react';

export function HeaderPopover({open,onClose,trigger,children}: {
  open:boolean;onClose:()=>void;trigger:ReactNode;children:ReactNode;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!open) return;
    function outside(event:PointerEvent) {
      if (!anchor.current?.contains(event.target as Node)) onClose();
    }
    function escape(event:KeyboardEvent) {
      if (event.key!=='Escape') return;
      onClose();
      anchor.current?.querySelector('button')?.focus();
    }
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',escape);
    };
  },[open,onClose]);
  return <div className="header-popover" ref={anchor}>{trigger}{open&&children}</div>;
}
