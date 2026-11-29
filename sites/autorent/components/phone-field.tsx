'use client';
import {useId, useState} from 'react';
import {phoneCountries} from '../lib/phone';

function splitPhone(value: string) {
  const cleaned = value.replace(/[ ().-]/g, '');
  if (cleaned.startsWith('+')) {
    const country = phoneCountries.find(item => cleaned.startsWith(item.prefix));
    if (country) return {code:country.code, digits:cleaned.slice(country.prefix.length)};
    return {code:'other', digits:cleaned.slice(1)};
  }
  return {code:'SV', digits:cleaned.replace(/\D/g, '')};
}

export function PhoneField({value, onChange, name, label='Celular'}: {
  value?:string; onChange?:(value:string)=>void; name?:string; label?:string;
}) {
  const [phone, setPhone] = useState(() => splitPhone(value ?? ''));
  const hint = useId();
  const country = phoneCountries.find(item => item.code === phone.code);
  const min = country?.min ?? 8, max = country?.max ?? 15;
  const prefix = country?.prefix ?? '+';
  function update(code:string, digits:string, nextPrefix:string) {
    setPhone({code, digits});
    onChange?.(digits ? (nextPrefix || '+') + digits : '');
  }
  return <fieldset className="phone-field">
    <legend>{label}</legend>
    <div className="phone-inputs">
      <label>País o región<select value={phone.code} onChange={event => {
        const next = phoneCountries.find(item => item.code === event.target.value);
        update(next?.code ?? 'other', '', next?.prefix ?? '');
      }}>
        {phoneCountries.map(item => <option key={item.code} value={item.code}>{item.name} {item.prefix}</option>)}
        <option value="other">Otro país</option>
      </select></label>
      <label>{country ? 'Número' : 'Número con código de país'}
        <input type="tel" inputMode="numeric" autoComplete={country?'tel-national':'tel'} required
          aria-describedby={hint} pattern={`[0-9]{${min},${max}}`} maxLength={max} value={phone.digits}
          onChange={event => update(phone.code, event.target.value.replace(/\D/g, '').slice(0,max), country?.prefix ?? '')}/>
      </label>
    </div>
    <small id={hint}>{min===max ? `${min} dígitos` : `${min} a ${max} dígitos`}</small>
    {name && <input type="hidden" name={name} value={phone.digits ? prefix+phone.digits : ''}/>}
  </fieldset>;
}
