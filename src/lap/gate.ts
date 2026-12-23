/**
 * The lap's gate, run inline at the top of its <head> before anything else loads (ES5, no imports).
 * It sends the visitor to the basic portfolio, keeping the hash, when:
 * - they prefer reduced motion (always: ?force3d never overrides this);
 * - there is no WebGL2, or no float render targets for the passes (unless ?force3d, which lets tests
 *   reach the lap on browsers with software GL).
 * The probe's context is released at once so it doesn't count against the browser's context limit.
 */
export const GATE =
  '(function(){var go=function(){location.replace("basic.html"+location.hash)};' +
  'if(matchMedia("(prefers-reduced-motion: reduce)").matches)return go();' +
  'if(new URLSearchParams(location.search).has("force3d"))return;' +
  'try{var gl=document.createElement("canvas").getContext("webgl2");' +
  'if(!gl||!(gl.getExtension("EXT_color_buffer_float")||gl.getExtension("EXT_color_buffer_half_float")))return go();' +
  'var lose=gl.getExtension("WEBGL_lose_context");if(lose)lose.loseContext()}catch(e){go()}})();';

/** Without JavaScript, the basic portfolio. */
export const NOSCRIPT = '<noscript><meta http-equiv="refresh" content="0; url=basic.html"></noscript>';
