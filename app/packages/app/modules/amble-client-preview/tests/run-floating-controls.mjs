import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const temporaryRoot = resolve(tmpdir());
const output = mkdtempSync(join(temporaryRoot, "amble-floating-controls-"));
if (dirname(output) !== temporaryRoot || !basename(output).startsWith("amble-floating-controls-"))
  throw new Error("Refusing cleanup outside the owned floating-control test directory");
// Execute the production gesture owner with deterministic Android events/timer/layout.
// Actual SDK compilation is separate; doubles do not qualify framework rendering.
const files = {
  "android/content/Context.java": `package android.content; public class Context {}`,
  "android/content/res/Resources.java": `package android.content.res; public class Resources {
    public static class Metrics { public float density=1; }
    public Metrics getDisplayMetrics(){return new Metrics();}
  }`,
  "android/graphics/Rect.java": `package android.graphics; public class Rect {
    public int left,top,right,bottom;
    public boolean isEmpty(){return right<=left||bottom<=top;}
  }`,
  "android/view/HapticFeedbackConstants.java": `package android.view; public class HapticFeedbackConstants {public static int LONG_PRESS=0;}`,
  "android/view/ViewConfiguration.java": `package android.view; public class ViewConfiguration {
    public static ViewConfiguration get(android.content.Context context){return new ViewConfiguration();}
    public int getScaledTouchSlop(){return 8;} public static int getLongPressTimeout(){return 500;}
  }`,
  "android/view/MotionEvent.java": `package android.view; public class MotionEvent {
    public static final int ACTION_DOWN=0,ACTION_UP=1,ACTION_MOVE=2,ACTION_CANCEL=3,ACTION_POINTER_DOWN=5;
    int action,count;float x,y;
    public MotionEvent(int a,float x,float y,int c){action=a;this.x=x;this.y=y;count=c;}
    public int getActionMasked(){return action;}public int getPointerCount(){return count;}
    public float getRawX(){return x;}public float getRawY(){return y;}
  }`,
  "android/widget/FrameLayout.java": `package android.widget; public class FrameLayout {
    public static class LayoutParams {public int leftMargin=12,topMargin=60,rightMargin=12;}
  }`,
  "android/view/View.java": `package android.view; import java.util.*; public class View {
    public interface OnTouchListener {boolean onTouch(View v,MotionEvent e);}
    public interface OnLayoutChangeListener {void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob);}
    public OnTouchListener touch;public List<OnLayoutChangeListener> listeners=new ArrayList<>();
    public int left,top,width,height,clicks,haptics,windowX,windowY,visibleBottom=844;
    public float tx,ty;public boolean shown=true,focus=true,pressed;public Runnable pending;
    public android.widget.FrameLayout.LayoutParams params=new android.widget.FrameLayout.LayoutParams();
    public android.content.Context getContext(){return new android.content.Context();}
    public android.content.res.Resources getResources(){return new android.content.res.Resources();}
    public void setOnTouchListener(OnTouchListener t){touch=t;}
    public void addOnLayoutChangeListener(OnLayoutChangeListener l){listeners.add(l);}
    public void removeOnLayoutChangeListener(OnLayoutChangeListener l){listeners.remove(l);}
    public boolean isShown(){return shown;}public boolean hasWindowFocus(){return focus;}
    public void setPressed(boolean p){pressed=p;}
    public boolean performHapticFeedback(int type){haptics++;return true;}
    public boolean performClick(){clicks++;return true;}
    public boolean postDelayed(Runnable r,long delay){if(delay!=500)throw new AssertionError();pending=r;return true;}
    public boolean removeCallbacks(Runnable r){if(pending==r)pending=null;return true;}
    public void getLocationOnScreen(int[] p){p[0]=windowX+(int)getX();p[1]=windowY+(int)getY();}
    public void getWindowVisibleDisplayFrame(android.graphics.Rect r){r.right=1000;r.bottom=visibleBottom;}
    public int getWidth(){return width;}public int getHeight(){return height;}
    public int getLeft(){return left;}public int getTop(){return top;}
    public float getX(){return left+tx;}public float getY(){return top+ty;}
    public void setTranslationX(float x){tx=x;}public void setTranslationY(float y){ty=y;}
    public android.widget.FrameLayout.LayoutParams getLayoutParams(){return params;}
    public void hold(){Runnable r=pending;pending=null;if(r!=null)r.run();}
  }`,
  "org/amble/preview/FloatingControlsTests.java": `package org.amble.preview;
import android.view.View;import android.view.MotionEvent;
public final class FloatingControlsTests {
  static int count;
  static void check(boolean value,String label){count++;if(!value)throw new AssertionError(label);}
  static void near(float a,float b,String label){check(Math.abs(a-b)<0.1,label+" "+a+" != "+b);}
  static void event(PreviewFloatingControls owner,View button,int action,float x,float y,int pointers){owner.onTouch(button,new MotionEvent(action,x,y,pointers));}
  public static void main(String[] args){
    View parent=new View();parent.width=390;parent.height=844;
    View button=new View();button.width=44;button.height=44;button.left=334;button.top=60;
    PreviewFloatingControls owner=new PreviewFloatingControls(button,parent);owner.setBottomInset(34);
    check(owner.contains(350,80),"initial button hit");check(!owner.contains(100,100),"page is outside reservation");
    event(owner,button,0,350,80,1);event(owner,button,1,350,80,1);
    check(button.clicks==1&&button.pending==null&&!button.pressed,"tap opens exactly once and retires hold");
    event(owner,button,0,350,80,1);button.hold();
    check(button.haptics==1&&!button.pressed,"held gesture activates with feedback");
    event(owner,button,2,116,300,1);near(button.getX(),100,"drag keeps finger offset x");near(button.getY(),280,"drag keeps finger offset y");
    event(owner,button,1,116,300,1);check(button.clicks==1,"drag release does not open menu");
    check(owner.contains(110,290)&&!owner.contains(350,80),"reservation follows moved button");
    event(owner,button,0,110,290,1);event(owner,button,1,110,290,1);check(button.clicks==2,"tap still opens after dragging");
    event(owner,button,0,110,290,1);event(owner,button,2,200,290,1);button.hold();event(owner,button,1,200,290,1);
    near(button.getX(),100,"movement before hold cannot drag");check(button.clicks==2,"early swipe cannot open menu");
    event(owner,button,0,110,290,1);button.hold();event(owner,button,2,-100,-100,1);event(owner,button,1,-100,-100,1);
    near(button.getX(),12,"left safe margin");near(button.getY(),60,"top status margin");
    event(owner,button,0,20,70,1);button.hold();event(owner,button,2,1000,2000,1);event(owner,button,1,1000,2000,1);
    near(button.getX(),334,"right safe margin");near(button.getY(),754,"bottom system margin");
    parent.visibleBottom=500;owner.setBottomInset(34);near(button.getY(),444,"keyboard stays clear");
    parent.visibleBottom=844;owner.setBottomInset(34);near(button.getY(),754,"keyboard close restores position");
    parent.width=844;parent.height=390;parent.visibleBottom=390;button.left=788;
    owner.onLayoutChange(parent,0,0,844,390,0,0,390,844);
    near(button.getX(),788,"rotation preserves horizontal anchor");near(button.getY(),300,"rotation clamps bottom");
    event(owner,button,0,800,310,1);button.hold();event(owner,button,5,800,310,2);event(owner,button,2,600,200,1);event(owner,button,1,600,200,1);
    near(button.getX(),788,"multitouch cancels drag");check(button.clicks==2,"multitouch cannot click");
    event(owner,button,0,800,310,1);event(owner,button,3,800,310,1);button.hold();check(button.pending==null,"cancel retires timer");
    event(owner,button,0,800,310,1);owner.cancel();button.hold();event(owner,button,1,800,310,1);
    check(button.clicks==2,"suspension cancels pending tap");
    event(owner,button,0,800,310,1);button.shown=false;button.hold();owner.cancel();button.shown=true;
    check(button.haptics==4,"hidden button cannot activate hold");
    event(owner,button,0,800,310,1);owner.dispose();button.hold();
    check(button.pending==null&&button.touch==null&&button.listeners.isEmpty()&&parent.listeners.isEmpty(),"disposal releases timers and listeners");
    check(!owner.contains(800,310),"disposed owner reserves no touches");
    System.out.println("PASS: "+count+" production Android floating-control gesture/layout/lifecycle cases (framework doubles)");
  }
}`,
};
try {
  const paths = Object.entries(files).map(([file, source]) => {
    const target = join(output, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, source);
    return target;
  });
  execFileSync(
    "javac",
    [
      "-d",
      output,
      resolve(directory, "../android/src/main/java/org/amble/preview/PreviewFloatingControls.java"),
      ...paths,
    ],
    { stdio: "inherit" },
  );
  execFileSync("java", ["-cp", output, "org.amble.preview.FloatingControlsTests"], {
    stdio: "inherit",
  });
} finally {
  rmSync(output, { recursive: true, force: true });
}
