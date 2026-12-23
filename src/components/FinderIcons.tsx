const PATHS = {
  find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
  x: 'M6 6l12 12M18 6L6 18',
  ok: 'M5 12l5 5L19 7',
  down: 'M6 9l6 6 6-6',
  time: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2',
  mix: 'M3 7h4l10 10h4M18 14l3 3-3 3M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3',
  all: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6',
  tv: 'M3 5h18v12H3zM8 21h8',
  play: 'M7 4l13 8-13 8z',
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
