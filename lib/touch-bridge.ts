// Tile widgets render inside sandboxed iframes, so their touch events never reach the wall.
// This tiny script forwards each widget's active touches to the parent, which merges them
// with touches on the board to drive two-finger pinch zoom (see SpatialBoard).
export const TOUCH_BRIDGE_SCRIPT =
  "<script>(function(){var send=function(e){try{var t=[];for(var i=0;i<e.touches.length;i++){var c=e.touches[i];t.push({id:c.identifier,x:c.clientX,y:c.clientY})}parent.postMessage({__f27touch:{touches:t}},\"*\")}catch(err){}};" +
  "[\"touchstart\",\"touchmove\",\"touchend\",\"touchcancel\"].forEach(function(n){addEventListener(n,send,{capture:true,passive:true})})})();<\/script>";

export function withTouchBridge(html: string | null | undefined): string {
  if (!html) return "";
  if (html.includes("__f27touch")) return html;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + TOUCH_BRIDGE_SCRIPT);
  return TOUCH_BRIDGE_SCRIPT + html;
}
