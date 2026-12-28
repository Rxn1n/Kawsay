/** Iconos SVG de trazo (24×24) dibujados para la app: sin dependencias externas. */

const PATHS = {
  journal: 'M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM4 18q0-2 2-2h13M8 7h7M8 11h4',
  bell: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4l-2 4zm6 3q2 3 4 0M12 3V2',
  spark: 'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',
  cup: 'M3 8h14v5q0 5-5 5H8q-5 0-5-5Zm14 1h1a3 3 0 0 1 0 6h-1M7 2v2m5-2v2M3 21h15',
  fruit: 'M12 9C1 2 3 18 8 21q1 1 4 0 3 1 4 0C21 18 23 2 12 9Zm0 0Q12 2 7 2m5 5q0-5 6-5-1 5-6 5Z',
  moon: 'M21 14a9 9 0 1 1-11-11 8 8 0 0 0 11 11Z',
  palette: 'M12 3a9 9 0 0 0 0 18c5 0-2-7 5-7 6 0 4-11-5-11ZM7 12h.2M10 8h.2M15 8h.2',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2Zm2-3v6m10-6v6M3 11h18M8 16h1m5 0h1',
  basket: 'm6 10 4-7m8 7-4-7M2 10h20l-3 10H5Zm8 4v3m4-3v3',
  drop: 'M12 2C9 7 5 10 5 14a7 7 0 0 0 14 0c0-4-4-7-7-12Zm-3 12q0 2 2 3',
  meal: 'M4 3v6q0 3 3 3t3-3V3M7 3v18m12 0V3q-5 2-5 11h5',
  home: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5',
  body: 'M12 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM5 9l7 1.5L19 9M12 10.5V15m0 0-3 6m3-6 3 6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
  back: 'm15 5-7 7 7 7',
  forward: 'm9 5 7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  search: 'm20 20-4.2-4.2M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13Z',
  star: 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z',
  barcode: 'M4 6v12M7 6v12M10 6v12M14 6v12M16 6v12M20 6v12',
  camera: 'M4 8h3l2-2.5h6L17 8h3v11H4V8Zm8 9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  flash: 'M13 3 5 14h6l-1 7 8-11h-6l1-7Z',
  edit: 'M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  circle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  checkCircle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-4-9 2.8 2.8L16.5 9',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-5v-5m0-3h.01',
  alert: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5m0 3h.01',
  close: 'M6 6l12 12M18 6 6 18',
  closeCircle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9 9l6 6m0-6-6 6',
  download: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14',
  upload: 'M12 16V5m0 0-4 4m4-4 4 4M5 20h14',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4l2.5 2.5M9.5 2.5h5',
  image: 'M4 5h16v14H4V5Zm0 11 4.5-4.5 4 4 2.5-2.5L20 18M15.5 9.5h.01',
  flip: 'M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15m0 5v-5h5',
  trash: 'M5 7h14M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
  scale: 'M5 4h14l1 16H4L5 4Zm7 4-2 4h4M12 8v4',
  resize: 'M4 9V4h5M20 15v5h-5M4 4l6 6m10 10-6-6M15 4h5v5M9 20H4v-5',
  chart: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  share: 'M12 15V3m0 0L8 7m4-4 4 4M6 11H5v10h14V11h-1',
  folder: 'M3 6h6l2 2h10v11H3V6Z',
  dumbbell: 'M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12',
  lock: 'M6 11h12v9H6v-9Zm2 0V8a4 4 0 1 1 8 0v3',
  calculator: 'M6 3h12v18H6V3Zm2 3h8v3H8V6Zm0 6h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01',
  trend: 'm3 17 6-6 4 4 8-8m0 0h-5m5 0v5',
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  filled?: boolean;
  label?: string;
}

export function Icon({ name, size = 22, className = '', filled = false, label }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
