'use client';

import { useState } from 'react';
import { formatMileage, mileageInputDigits } from '../lib/mileage';

export function MileageInput({required = false}: {required?: boolean}) {
  const [value, setValue] = useState('');
  return <input name="kilometraje" type="text" inputMode="numeric" value={value}
    required={required} placeholder="Ej. 125.430"
    onKeyDown={event=>{if(event.key==='.'||event.key===',')event.preventDefault();}}
    onPaste={event=>{
      event.preventDefault();
      const digits=mileageInputDigits(event.clipboardData.getData('text'));
      if(digits!==null)setValue(formatMileage(digits));
    }}
    onChange={event=>{
      const input=event.currentTarget;
      const raw=input.value;
      const caret=input.selectionStart??raw.length;
      if(!/^[0-9.]*$/.test(raw))return;
      const digits=raw.replace(/\./g,'');
      if(digits.length>6)return;
      const formatted=formatMileage(digits);
      const leftDigits=raw.slice(0,caret).replace(/\./g,'').length;
      let position=0;
      for(let seen=0;position<formatted.length&&seen<leftDigits;position++){
        if(formatted[position]!=='.')seen++;
      }
      setValue(formatted);
      requestAnimationFrame(()=>input.setSelectionRange(position,position));
    }}/>;
}
