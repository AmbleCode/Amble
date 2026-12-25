package org.amble.preview;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** UI-free bounded policy used by the real native authentication owner. */
public final class PreviewAuthentication {
  static boolean id(String value){return value!=null&&value.matches("[A-Za-z0-9_-]{32,128}");}
  static String[] intent(String raw,String origin){
    try{if(raw==null||raw.length()>1024)return null;URI u=new URI(raw),o=new URI(origin);
      if(!u.getScheme().equals(o.getScheme())||!u.getHost().equals(o.getHost())||u.getPort()!=o.getPort()||u.getUserInfo()!=null||u.getFragment()!=null||!"/__amble/preview-auth/start".equals(u.getRawPath()))return null;
      Map<String,String> fields=new HashMap<>();for(String field:u.getRawQuery().split("&")){String[] parts=field.split("=",2);if(parts.length!=2||fields.put(parts[0],URLDecoder.decode(parts[1],StandardCharsets.UTF_8.name()))!=null)return null;}
      String provider=fields.get("provider"),request=fields.get("request");return fields.size()==2&&provider!=null&&provider.matches("[A-Za-z0-9_-]{1,64}")&&id(request)?new String[]{provider,request}:null;
    }catch(Exception error){return null;}
  }
  static boolean publicLaunch(String raw){try{URI u=new URI(raw);String h=u.getHost();return raw.length()<=2048&&"https".equals(u.getScheme())&&u.getPort()==-1&&u.getUserInfo()==null&&u.getFragment()==null&&h!=null&&h.contains(".")&&h.matches("[A-Za-z0-9.-]+")&&!h.matches("[0-9.]+")&&!h.toLowerCase().matches(".*\\.(localhost|local|internal|lan|home|test)")&&!h.endsWith(".");}catch(Exception error){return false;}}
  static boolean completionPath(String path){try{if(path==null||path.length()>512||!path.startsWith("/")||path.startsWith("//"))return false;String decoded=URLDecoder.decode(path,StandardCharsets.UTF_8.name());return !decoded.startsWith("//")&&!decoded.matches(".*[?#\\\\\\x00-\\x20].*")&&new URI(path).normalize().toString().equals(path)&&new URI(decoded).normalize().toString().equals(decoded);}catch(Exception error){return false;}}
  private String permit;
  private long deadline;
  private int generation;
  String issue(int generation,long deadline){this.generation=generation;this.deadline=deadline;return permit=UUID.randomUUID().toString().replace("-","");}
  boolean consume(String raw,boolean exactFrame,boolean foreground,boolean grantedMedia,int generation,long now){
    if(!exactFrame||!foreground||grantedMedia||this.generation!=generation||now>=deadline||!id(raw)||!raw.equals(permit))return false;
    permit=null;return true;
  }
  void retire(){permit=null;deadline=0;generation++;}
}
