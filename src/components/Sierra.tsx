import { useId } from 'react';

export function Brand() {
  return <span className="brand">
    <svg width="31" height="31" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
      <path d="M3 5h6v11L21 5h8L16 17l12 11h-9L9 18v10H3Z" />
      <circle cx="25" cy="16" r="3.1" />
    </svg>Kawsay
  </span>;
}

/** Paisaje local. El identificador también permite mostrar varias vistas en la misma página. */
export function Sierra() {
  const id = useId();
  const paint = (key: string) => 'url(#' + id + key + ')';
  return <svg className="sierra" viewBox="0 0 480 240" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id={id+'sky'} x2="0" y2="1">
        <stop stopColor="var(--night)" /><stop offset=".48" stopColor="var(--haze)" /><stop offset=".72" stopColor="#ffda91" />
      </linearGradient>
      <linearGradient id={id+'snow'} x2="0" y2="1">
        <stop stopColor="#fff5ce" /><stop offset="1" stopColor="var(--haze)" />
      </linearGradient>
      <linearGradient id={id+'rock'} x2=".3" y2="1">
        <stop stopColor="var(--night)" /><stop offset="1" stopColor="var(--ridge)" />
      </linearGradient>
      <linearGradient id={id+'lake'} x2="0" y2="1">
        <stop stopColor="var(--haze)" /><stop offset="1" stopColor="var(--night)" />
      </linearGradient>
      <radialGradient id={id+'glow'}>
        <stop stopColor="#ffd480" stopOpacity=".85" /><stop offset="1" stopColor="#ffd480" stopOpacity="0" />
      </radialGradient>
      <path id={id+'pine'} d="M0 0 -3 10 -1.5 9 -5 16 -2 15 -6 23 6 23 2 15 5 16 1.5 9 3 10Z" />
    </defs>
    <path fill={paint('sky')} d="M0 0H480V240H0Z" />
    <circle cx="384" cy="79" r="111" fill={paint('glow')} />
    <g fill="none" stroke="#fff7c8" strokeOpacity=".3" strokeWidth=".75">
      <circle cx="384" cy="79" r="48" /><circle cx="384" cy="79" r="61" /><circle cx="384" cy="79" r="82" />
    </g>
    <circle cx="384" cy="79" r="34" fill="#fff1bd" />
    <g fill="#fff6dc" opacity=".6">
      <path d="M270 69q27-2 32-4l18 2 29 2ZM390 88l45-4 14 1 31-4v7ZM176 94l61-6 36 6Z" />
      <circle cx="239" cy="31" r="1.2"/><circle cx="268" cy="48" r="1"/><circle cx="447" cy="27" r="1.2"/><circle cx="187" cy="52" r=".9"/>
    </g>
    <path stroke="var(--night)" strokeWidth="1.6" fill="none" d="M270 56q5-1 8 3 1-5 6-6m9-10q3 0 5 3 1-4 5-4m-39 3q3 0 5 2 1-3 4-4" />
    <path fill="var(--ridge)" opacity=".63" d="M0 100 120 76 164 123 204 101 229 113 242 107 293 132 366 126 400 104 410 107 427 96 432 98 456 81 480 96V192H0Z" />
    <path fill={paint('rock')} d="M89 179 189 152 241 138 279 111 291 108 324 78 335 76 345 70 355 74 370 92 376 94 387 109 415 129 466 163V192H89Z" />
    <path fill="var(--haze)" d="M345 70 355 74 370 92 376 94 387 109 415 129 379 115 359 96 363 107 355 101 344 91 349 114 338 100 335 87Z" />
    <path fill={paint('snow')} d="m278 113 13-5 33-30 11-2 10-6 10 4 15 18 6 2 11 15-16-10-9-9 2 7-12-10-7-12-4 8-6 1-7 14 1-12-13 16-6-1-16 13 12-15Z" />
    <path fill="var(--night)" opacity=".65" d="m193 159 79-24 29-16-10 11 30-17-24 23 34-13-73 48Z" />
    <path fill="var(--ridge)" d="m480 96-40 21-22 2-55 29-70 28h187Z"/>
    <path fill={paint('lake')} d="M0 169H480V240H0Z"/>
    <path fill="#fff4ca" opacity=".6" d="M341 171h65l-18 2h-35zm11 5h39l-24 2zm7 5h18l6 1h-29zm6 5h15l-11 1zm-55 6 55-2 8 2zm-7 6h31l4 1h-40z"/>
    <path fill="var(--night)" d="M480 119 451 131 439 132 400 153 377 159 345 169 420 170 480 165ZM0 79 105 83 156 110 181 116 221 144 273 156 305 172 340 179 0 188Z" />
    <g fill="var(--deep)">
      <path d="M0 125 130 141 167 157 216 175 261 198 319 204 283 209 358 228 451 240H0ZM480 150 448 172 439 175 418 189 383 202 356 205 394 211 326 234 290 240H480Z" />
      {Array.from({ length: 42 }, (_, i) => {
        const x = (i * 47) % 122;
        const scale = (.28 + (i * 31 % 13) / 10) * (1 - x / 170);
        return <use key={i} href={'#'+id+'pine'} transform={'translate('+(i%2 ? 481-x : 136+x)+' '+((i%2 ? 160 : 151)+x*.45-scale*21)+') scale('+scale+')'} />;
      })}
    </g>
  </svg>;
}
