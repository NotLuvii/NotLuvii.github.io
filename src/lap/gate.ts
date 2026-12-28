/**
 * The lap's gate, run inline at the top of its <head> before anything else loads (ES5, no imports).
 * It sends the visitor to the basic portfolio, keeping the hash, when:
 * - they prefer reduced motion (always: ?force3d never overrides this);
 * - there is no WebGL2, or no float render targets for the passes (unless ?force3d, which lets tests
 *   reach the lap on browsers with software GL).
 * If they stay, and the visit begins at the grid, it puts the startup screen up before the first paint
 * (intro.ts): not for an address into the lap, nor with a debug flag, unless ?intro asks for it. Should the
 * lap's own script never come, it takes it down again.
 * The probe's context is released at once so it doesn't count against the browser's context limit.
 */
export const GATE =
  '(function(){var go=function(){location.replace("basic.html"+location.hash)};' +
  'var q=new URLSearchParams(location.search);' +
  'var stay=function(){if(location.hash||!q.has("intro")&&["force3d","still","clean","s","chapter"].some(function(f){return q.has(f)}))return;' +
  'var d=document.documentElement.dataset;d.intro="";setTimeout(function(){if(!d.scene)delete d.intro},8000)};' +
  'if(matchMedia("(prefers-reduced-motion: reduce)").matches)return go();' +
  'if(q.has("force3d"))return stay();' +
  'try{var gl=document.createElement("canvas").getContext("webgl2");' +
  'if(!gl||!(gl.getExtension("EXT_color_buffer_float")||gl.getExtension("EXT_color_buffer_half_float")))return go();' +
  'var lose=gl.getExtension("WEBGL_lose_context");if(lose)lose.loseContext()}catch(e){return go()}stay()})();';

/** Without JavaScript, the basic portfolio. */
export const NOSCRIPT = '<noscript><meta http-equiv="refresh" content="0; url=basic.html"></noscript>';

/** A project's own page (project/main.ts): it stays, whatever the device can do. Where motion is welcome and there is
    WebGL2 it says so before the first paint, so that the page comes up as it will stay; should its script never come,
    it takes that back, and the page reads as it is written. */
export const PAGE_GATE =
  '(function(){if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;' +
  'if(!new URLSearchParams(location.search).has("force3d"))try{var gl=document.createElement("canvas").getContext("webgl2");' +
  'if(!gl||!(gl.getExtension("EXT_color_buffer_float")||gl.getExtension("EXT_color_buffer_half_float")))return;' +
  'var lose=gl.getExtension("WEBGL_lose_context");if(lose)lose.loseContext()}catch(e){return}' +
  'var d=document.documentElement.dataset;d.live=d.moving="";setTimeout(function(){if(d.moving!==undefined){delete d.moving;delete d.live}},8000)})();';
