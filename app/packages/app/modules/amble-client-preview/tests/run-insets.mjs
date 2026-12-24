import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(
  resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
  "utf8",
);
const start = source.indexOf("  private android.view.WindowInsets applyPreviewInsets(");
const end = source.indexOf("  @Override public void onConfigurationChanged(", start);
if (start < 0 || end < 0) throw new Error("Production inset method unavailable");
const method = source.slice(start, end);
const temporaryRoot = resolve(tmpdir());
const output = mkdtempSync(join(temporaryRoot, "amble-preview-insets-"));
if (dirname(output) !== temporaryRoot || !basename(output).startsWith("amble-preview-insets-"))
  throw new Error("Refusing cleanup outside the owned inset-test directory");
const files = {
  "android/os/Build.java": `package android.os; public class Build { public static class VERSION { public static int SDK_INT; } }`,
  "android/graphics/Insets.java": `package android.graphics; public class Insets {
    public final int left,top,right,bottom;
    public Insets(int l,int t,int r,int b){left=l;top=t;right=r;bottom=b;}
    public static final Insets NONE=new Insets(0,0,0,0);
  }`,
  "android/view/DisplayCutout.java": `package android.view; public class DisplayCutout {
    public int getSafeInsetLeft(){return 0;} public int getSafeInsetTop(){return 0;}
    public int getSafeInsetRight(){return 0;} public int getSafeInsetBottom(){return 0;}
  }`,
  "android/view/WindowInsets.java": `package android.view; import android.graphics.Insets;
  public class WindowInsets {
    public final Insets bars; public final int keyboard;
    public WindowInsets(Insets b,int k){bars=b;keyboard=k;}
    public Insets getInsets(int types){return (types & Type.ime())!=0 ? new Insets(0,0,0,keyboard) : bars;}
    public int getSystemWindowInsetLeft(){return bars.left;} public int getStableInsetLeft(){return bars.left;}
    public int getSystemWindowInsetTop(){return bars.top;} public int getStableInsetTop(){return bars.top;}
    public int getSystemWindowInsetRight(){return bars.right;} public int getStableInsetRight(){return bars.right;}
    public int getSystemWindowInsetBottom(){return Math.max(bars.bottom,keyboard);} public int getStableInsetBottom(){return bars.bottom;}
    public DisplayCutout getDisplayCutout(){return null;}
    public WindowInsets inset(int l,int t,int r,int b){return new WindowInsets(new Insets(Math.max(0,bars.left-l),Math.max(0,bars.top-t),Math.max(0,bars.right-r),Math.max(0,bars.bottom-b)),Math.max(0,keyboard-b));}
    public static class Type { public static int systemBars(){return 1;} public static int displayCutout(){return 2;} public static int ime(){return 4;} }
    public static class Builder {
      private Insets bars; private final int keyboard;
      public Builder(WindowInsets old){bars=old.bars;keyboard=old.keyboard;}
      public Builder setInsets(int types,Insets value){if(types!=3)throw new AssertionError("only handled bars/cutout may be cleared");bars=value;return this;}
      public WindowInsets build(){return new WindowInsets(bars,keyboard);}
    }
  }`,
  "android/view/ViewGroup.java": `package android.view; public class ViewGroup { public static class LayoutParams { public int height; } }`,
  "android/widget/FrameLayout.java": `package android.widget; public class FrameLayout { public static class LayoutParams extends android.view.ViewGroup.LayoutParams { public int topMargin,leftMargin,rightMargin,bottomMargin; } }`,
  "android/widget/LinearLayout.java": `package android.widget; public class LinearLayout { public static class LayoutParams extends android.view.ViewGroup.LayoutParams { public int topMargin,leftMargin,rightMargin,bottomMargin; } }`,
  "org/amble/preview/InsetsTests.java": `package org.amble.preview;
import android.os.Build; import android.graphics.Insets; import android.view.WindowInsets; import android.widget.LinearLayout;
public final class InsetsTests {
  boolean expanded=true,keepContentInSafeArea=false,navigationVisible=false;
  final View rootLayout=new View(),toolbar=new View(),floatingControls=new View(),stopMedia=new View();
  FloatingDrag floatingDrag;
  static class FloatingDrag { void setBottomInset(int inset){} }
  InsetsTests(){floatingControls.params=new android.widget.FrameLayout.LayoutParams();stopMedia.params=new LinearLayout.LayoutParams();}
  static class View {
    int left,top,right,bottom; android.view.ViewGroup.LayoutParams params=new android.view.ViewGroup.LayoutParams();
    void setPadding(int l,int t,int r,int b){left=l;top=t;right=r;bottom=b;}
    android.view.ViewGroup.LayoutParams getLayoutParams(){return params;}
    void setLayoutParams(android.view.ViewGroup.LayoutParams value){params=value;}
  }
  static class Metrics { final float density=2; }
  static class Resources { Metrics getDisplayMetrics(){return new Metrics();} }
  Resources getResources(){return new Resources();}
${method}
  static void check(boolean value,String message){if(!value)throw new AssertionError(message);}
  public static void main(String[] args){
    int count=0;
    for(int api:new int[]{29,30,36}){
      Build.VERSION.SDK_INT=api;
      InsetsTests owner=new InsetsTests();
      WindowInsets visible=new WindowInsets(new Insets(12,48,16,34),0);
      check(owner.applyPreviewInsets(visible)==visible,"full page receives original insets");count++;
      check(owner.rootLayout.top==0&&owner.rootLayout.bottom==0,"full page has no native system padding");count++;
      check(owner.toolbar.params.height==152,"navigation keeps its 52dp target below status bar");count++;
      android.widget.FrameLayout.LayoutParams floating=(android.widget.FrameLayout.LayoutParams)owner.floatingControls.params;
      check(floating.topMargin==72&&floating.leftMargin==36&&floating.rightMargin==40,"native controls avoid status/cutout edges");count++;
      LinearLayout.LayoutParams stop=(LinearLayout.LayoutParams)owner.stopMedia.params;
      check(stop.topMargin==48&&stop.leftMargin==12&&stop.rightMargin==16,"media stop row remains reachable");count++;
      owner.navigationVisible=true;owner.applyPreviewInsets(visible);
      check(stop.topMargin==0&&floating.topMargin==24,"navigation consumes its own top space once");count++;
      owner.keepContentInSafeArea=true;
      WindowInsets keyboard=new WindowInsets(visible.bars,320);
      WindowInsets forwarded=owner.applyPreviewInsets(keyboard);
      check(owner.rootLayout.left==12&&owner.rootLayout.top==48&&owner.rootLayout.right==16&&owner.rootLayout.bottom==34,"fitted native frame reserves system space, not keyboard height");count++;
      check(forwarded.bars.top==0&&forwarded.bars.bottom==0,"fitted page avoids duplicate system padding");count++;
      check(forwarded.keyboard==(api==29?286:320),"keyboard remainder reaches WebView");count++;
      WindowInsets cleared=owner.applyPreviewInsets(new WindowInsets(Insets.NONE,0));
      check(cleared.keyboard==0&&owner.rootLayout.top==0&&owner.rootLayout.bottom==0,"zero update clears previous padding");count++;
      owner.expanded=false;owner.keepContentInSafeArea=false;owner.applyPreviewInsets(visible);
      check(owner.rootLayout.top==48&&owner.toolbar.params.height==104,"restored native chrome reserves bars once");count++;
    }
    System.out.println("PASS: "+count+" actual Android inset-method cases with API 29/30/36 doubles; not framework rendering");
  }
}
`,
};

try {
  const paths = Object.entries(files).map(([file, text]) => {
    const target = join(output, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
    return target;
  });
  execFileSync(
    "javac",
    [
      "-d",
      output,
      resolve(directory, "../android/src/main/java/org/amble/preview/PreviewPresentation.java"),
      ...paths,
    ],
    { stdio: "inherit" },
  );
  execFileSync("java", ["-cp", output, "org.amble.preview.InsetsTests"], { stdio: "inherit" });
} finally {
  rmSync(output, { recursive: true, force: true });
}
