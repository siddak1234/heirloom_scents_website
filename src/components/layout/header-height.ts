/*
 * The sticky header's height, published as --header-h for the scroll offset
 * and the scent deck's panes (globals.css, --nav-h).
 *
 * SiteHeader keeps it current once the page is interactive, but its effect
 * runs only after hydration. Until then --nav-h would be the no-JavaScript
 * fallback (181px below desk, 82px at desk), and every pane would grow by the
 * difference as the page hydrated — up to 102px at 813–860px. So the layout
 * also runs this inline, straight after the header. The browser runs it as it
 * parses, once the stylesheets have loaded and before anything below the
 * header is laid out, so the first paint already has the real height.
 *
 * It keeps watching, too. The header can re-wrap before the page hydrates: a
 * scrollbar that takes up width appears only once the rest of the page has
 * arrived, and a web font can land late. A ResizeObserver reports either
 * before the next paint.
 *
 * It sets a style on <html> before React hydrates it, which is why <html>
 * carries suppressHydrationWarning.
 */

export const SITE_HEADER_ID = "site-header";

export const MEASURE_HEADER_SCRIPT = `(function(){var h=document.getElementById(${JSON.stringify(SITE_HEADER_ID)});if(!h)return;var s=document.documentElement.style;function p(){s.setProperty("--header-h",Math.ceil(h.getBoundingClientRect().height)+"px")}p();if(window.ResizeObserver)new ResizeObserver(p).observe(h)})()`;
