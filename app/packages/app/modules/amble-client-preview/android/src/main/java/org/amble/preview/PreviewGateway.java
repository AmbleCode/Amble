package org.amble.preview;

import java.io.*;
import java.net.Socket;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.*;

/** One fixed-target relay stream per authenticated TLS connection; no arbitrary destinations. */
final class PreviewGateway implements AutoCloseable {
  interface Listener { void event(int type,String stream,byte[] bytes,int request); }
  private final SSLServerSocket server;
  private final Listener listener;
  private final Map<String,Connection> connections=new ConcurrentHashMap<>();
  private final Set<Socket> handshakes=ConcurrentHashMap.newKeySet();
  private final Semaphore slots=new Semaphore(PreviewBroker.MAX_STREAMS);
  private volatile boolean closed;
  private volatile boolean suspended;
  PreviewGateway(PreviewCertificates certificates,Listener listener)throws Exception {
    this.listener=listener;server=certificates.listen();
    new Thread(()->{
      while(!closed)try{
        SSLSocket socket=(SSLSocket)server.accept();
        if(suspended||!slots.tryAcquire()){socket.close();continue;}
        handshakes.add(socket);
        new Thread(()->accept(socket),"amble-preview-stream").start();
      }catch(IOException error){if(!closed)close();}
    },"amble-preview-listener").start();
  }
  String origin(){return "https://127.0.0.1:"+server.getLocalPort();}
  private void accept(SSLSocket socket){Connection connection=null;
    try{
      PreviewTls.configure(socket);
      socket.setSoTimeout(10000);socket.startHandshake();socket.setSoTimeout(0);
      synchronized(this){if(closed||suspended)return;
      connection=new Connection(socket);connections.put(connection.id,connection);handshakes.remove(socket);}
      listener.event(PreviewBroker.OPEN,connection.id,null,0);connection.read();
    }catch(Exception error){/* TLS denial and revoked streams do not expose diagnostics or bytes. */}
    finally{handshakes.remove(socket);if(connection!=null)connection.close();else{try{socket.close();}catch(IOException ignored){}finally{slots.release();}}}
  }
  void start(String id,int window){Connection connection=connections.get(id);if(connection!=null)connection.start(window);}
  void credit(String id,int bytes){Connection connection=connections.get(id);if(connection!=null)connection.credit(bytes);}
  void write(String id,byte[] bytes,int request){Connection connection=connections.get(id);if(connection!=null)connection.write(bytes,request);}
  void close(String id){Connection connection=connections.get(id);if(connection!=null)connection.close();}
  synchronized void suspend(){suspended=true;for(Socket socket:handshakes)closeSocket(socket,()->{});}
  synchronized void resume(){if(!closed)suspended=false;notifyAll();}
  private synchronized boolean awaitActive(Connection connection)throws InterruptedException{while(suspended&&!closed&&!connection.dead.get())wait();return !closed&&!connection.dead.get();}
  private synchronized void wake(){notifyAll();}
  private void closeSocket(Socket socket,Runnable after){new Thread(()->{try{socket.close();}catch(IOException ignored){}finally{after.run();}},"amble-preview-close").start();}
  public void close(){if(closed)return;closed=true;wake();try{server.close();}catch(IOException ignored){}for(Socket socket:handshakes)closeSocket(socket,()->{});for(Connection connection:connections.values())connection.close();}
  private final class Connection {
    final String id=UUID.randomUUID().toString();final SSLSocket socket;
    final Semaphore available=new Semaphore(0),frames=new Semaphore(64);final AtomicBoolean dead=new AtomicBoolean();
    final ArrayDeque<Integer> sentFrames=new ArrayDeque<>();
    final ThreadPoolExecutor writer=new ThreadPoolExecutor(1,1,0,TimeUnit.SECONDS,new ArrayBlockingQueue<>(4));
    int outstanding,queued;boolean started;
    Connection(SSLSocket socket){this.socket=socket;}
    synchronized void start(int window){if(started||window!=PreviewBroker.WINDOW){close();return;}started=true;available.release(window);}
    synchronized void credit(int bytes){if(bytes<=0||bytes>outstanding){close();return;}outstanding-=bytes;int remaining=bytes;while(remaining>0){int first=sentFrames.removeFirst();if(remaining>=first){remaining-=first;frames.release();}else{sentFrames.addFirst(first-remaining);remaining=0;}}available.release(bytes);}
    void read()throws Exception{
      byte[] buffer=new byte[PreviewBroker.FRAME];InputStream input=socket.getInputStream();
      while(!dead.get()){
        if(!awaitActive(this))break;
        frames.acquire();available.acquire();if(dead.get())break;
        int drained=available.drainPermits();
        int allowance=1+Math.min(drained,PreviewBroker.FRAME-1);
        if(drained>PreviewBroker.FRAME-1)available.release(drained-(PreviewBroker.FRAME-1));
        int length=input.read(buffer,0,allowance);
        if(!awaitActive(this))break;
        if(length<0){available.release(allowance);break;}
        if(length<allowance)available.release(allowance-length);
        synchronized(this){outstanding+=length;sentFrames.addLast(length);if(outstanding>PreviewBroker.WINDOW)throw new IOException("PREVIEW_BUFFER_LIMIT");}
        listener.event(PreviewBroker.DATA,id,Arrays.copyOf(buffer,length),0);
      }
    }
    synchronized void write(byte[] bytes,int request){
      if(dead.get()||bytes==null||bytes.length==0||bytes.length>PreviewBroker.FRAME||queued+bytes.length>PreviewBroker.WINDOW){close();return;}
      queued+=bytes.length;
      try{writer.execute(()->{try{if(!awaitActive(this))return;socket.getOutputStream().write(bytes);socket.getOutputStream().flush();synchronized(this){queued-=bytes.length;}listener.event(PreviewBroker.WRITTEN,id,null,request);}catch(Exception error){close();}});}catch(RejectedExecutionException error){close();}
    }
    void close(){if(!dead.compareAndSet(false,true))return;wake();connections.remove(id);frames.release();available.release(PreviewBroker.WINDOW);writer.shutdownNow();closeSocket(socket,()->slots.release());listener.event(PreviewBroker.CLOSED,id,null,0);}
  }
}
