const paths: Record<string, string> = {
  home:'M3 10l9-7 9 7v10h-6v-6H9v6H3z',
  book:'M3 5c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2z M12 7v14',
  chat:'M21 11a8 8 0 0 1-8 8H8l-5 3 2-6a8 8 0 1 1 16-5z',
  bag:'M4 8h16l-1 13H5z M8 8V6a4 4 0 0 1 8 0v2',
  user:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c0-5 3-7 8-7s8 2 8 7',
  bell:'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 20h4',
  menu:'M4 6h16 M4 12h16 M4 18h16',
  trophy:'M7 3h10v6a5 5 0 0 1-10 0z M7 5H3v3a4 4 0 0 0 4 4 M17 5h4v3a4 4 0 0 1-4 4 M12 14v5 M8 21h8',
  target:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  spark:'M12 2l2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3z',
  settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M10 3h4l1 3 3-1 3 3-2 3 2 3-3 3-3-1-1 4h-4l-1-4-3 1-3-3 2-3-2-3 3-3 3 1z',
  search:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M15 15l6 6',
  users:'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21c0-5 3-7 7-7s7 2 7 7 M17 5a4 4 0 0 1 0 8 M18 15c3 0 5 2 5 6',
  back:'M9 5l7 7-7 7', star:'M12 3l3 6 6 1-4.5 4.5 1 6L12 17l-5.5 3.5 1-6L3 10l6-1z',
};
export function HubIcon({ name }: { name: string }) {
  return <svg className="hub-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name] || paths.spark} /></svg>;
}
