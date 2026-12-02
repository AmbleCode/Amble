package org.amble.preview;

/** Presentation never changes the immutable workspace-tools grant. Distances are in dp. */
final class PreviewNavigation {
  /** Width of the reserved Agent-return band, in dp. Matches the iOS point value. */
  static final double EDGE_BAND=28;

  /** A developer swipe may only begin inside the reserved edge band, so an app's own carousel,
   * pager or horizontal scroller keeps interior drags. */
  static boolean beginsInEdgeBand(double x,double width){
    if(!Double.isFinite(x)||!Double.isFinite(width)||width<=0||x<0)return false;
    return x>=width-EDGE_BAND&&x<=width;
  }

  /** Origin and current lifecycle are checked again when the recognizer ends. */
  static String swipeDestination(String from,double x,boolean chrome,double dx,double dy,double width,
      boolean workspaceTools,boolean expanded,boolean ready,boolean active,boolean cancelled){
    if(!active||cancelled||!Double.isFinite(x)||x<0||x>width)return null;
    if(!chrome&&!beginsInEdgeBand(x,width))return null;
    if(expanded&&(!"app".equals(from)||dx>=0||(!chrome&&x<width-EDGE_BAND)))return null;
    return destination(from,dx,dy,width,workspaceTools,false,ready);
  }

  static String destination(String from,double dx,double dy,double width,boolean workspaceTools,boolean expanded,boolean ready){
    if(!workspaceTools||expanded||!ready||!Double.isFinite(width)||width<=0||!Double.isFinite(dx)||!Double.isFinite(dy)
      ||Math.abs(dx)<Math.max(140,width*0.4)||Math.abs(dx)<=Math.abs(dy)*2)return null;
    if("app".equals(from))return dx<0?"agent":null;
    if("agent".equals(from))return dx>0?"app":null;
    return null;
  }
}
