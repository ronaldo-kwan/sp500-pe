/** "?v=..." from the script's own address. The data is asked for with it too, so that everything on a page is from one build. */
export const VERSION = new URL(import.meta.url).search;
