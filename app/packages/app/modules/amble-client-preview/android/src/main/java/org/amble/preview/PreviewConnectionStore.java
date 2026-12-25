package org.amble.preview;

import android.content.Context;
import android.security.keystore.*;
import android.util.AtomicFile;
import java.io.*;
import java.security.KeyStore;
import java.nio.charset.StandardCharsets;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

/** Long-lived host grants stay encrypted in the application's private directory. */
final class PreviewConnectionStore {
  // COMPAT(ambleStorageKeys): added 2026-11-21, remove after 2027-05-16. The Keystore alias was
  // amble-preview-connections-v1 before the rename and amble-preview-connections-v1 in v0.2.0. The
  // file is encrypted with whichever alias wrote it, so reading tries each existing alias and writing
  // keeps the one that decrypted (a new store uses the current alias, which v0.2.0 also reads).
  private static final String ALIAS = "amble-preview-connections-v1";
  private static final String RENAMED_ALIAS = "amble-preview-connections-v1";
  private String active;
  private final AtomicFile file;
  PreviewConnectionStore(Context context) { file = new AtomicFile(new File(context.getNoBackupFilesDir(), "private-preview-connections.enc")); }
  private SecretKey key() throws Exception { return key(active != null ? active : RENAMED_ALIAS); }
  private SecretKey key(String alias) throws Exception {
    KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
    if (!store.containsAlias(alias)) {
      KeyGenerator generator = KeyGenerator.getInstance("AES", "AndroidKeyStore");
      generator.init(new KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build()); generator.generateKey();
    }
    return (SecretKey)store.getKey(alias, null);
  }
  synchronized JSONArray read() throws Exception {
    if (!file.getBaseFile().exists()) return new JSONArray();
    if (file.getBaseFile().length() > 262144) throw new IOException("PREVIEW_STORAGE_LIMIT");
    byte[] encoded = file.readFully();
    if (encoded.length < 28) throw new IOException("PREVIEW_STORAGE_INVALID");
    KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
    java.util.ArrayList<String> candidates = new java.util.ArrayList<>();
    if (active != null) candidates.add(active);
    for (String alias : new String[] { ALIAS, RENAMED_ALIAS })
      if (!candidates.contains(alias) && store.containsAlias(alias)) candidates.add(alias);
    if (candidates.isEmpty()) candidates.add(ALIAS);
    Exception last = null;
    for (String alias : candidates) {
      try {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(alias), new GCMParameterSpec(128, encoded, 0, 12));
        JSONArray value = new JSONArray(new String(cipher.doFinal(encoded, 12, encoded.length - 12), StandardCharsets.UTF_8));
        active = alias;
        return value;
      } catch (Exception error) { last = error; }
    }
    throw last;
  }
  synchronized void put(String json) throws Exception {
    if (json.length() > 4096) throw new IOException("PREVIEW_RESPONSE_LIMIT");
    JSONObject connection = new JSONObject(json);
    String id = connection.getString("connectionId");
    JSONArray old = read(), next = new JSONArray();
    for (int i = 0; i < old.length(); i++) if (!old.getJSONObject(i).getString("connectionId").equals(id)) next.put(old.getJSONObject(i));
    if (next.length() >= 256) throw new IOException("PREVIEW_STORAGE_LIMIT");
    next.put(connection);
    write(next);
  }
  synchronized void remove(String id, String serverId) throws Exception {
    if (!id.startsWith("account:") || id.length() > 200) throw new IOException("PREVIEW_STORAGE_INVALID");
    JSONArray old = read(), next = new JSONArray();
    for (int i = 0; i < old.length(); i++) {
      JSONObject entry = old.getJSONObject(i);
      String host = entry.getJSONObject("offer").getString("serverId");
      if (!entry.getString("connectionId").equals(id) || !host.equals(serverId)) next.put(entry);
    }
    write(next);
  }
  synchronized void removeManual(String json) throws Exception {
    if (json.length() > 8192) throw new IOException("PREVIEW_ACCESS_DENIED");
    JSONObject expected = new JSONObject(json);
    String id = expected.getString("connectionId");
    if (id.isEmpty() || id.length() > 200 || id.startsWith("account:")) throw new IOException("PREVIEW_ACCESS_DENIED");
    JSONArray old = read(), next = new JSONArray();
    int matches = 0;
    for (int i = 0; i < old.length(); i++) {
      JSONObject entry = old.getJSONObject(i);
      if (!entry.getString("connectionId").equals(id)) { next.put(entry); continue; }
      if (!sameValue(entry, expected)) throw new IOException("PREVIEW_ACCESS_DENIED");
      matches++;
    }
    if (matches != 1) throw new IOException("PREVIEW_ACCESS_DENIED");
    write(next);
  }
  private static boolean sameValue(Object left, Object right) throws JSONException {
    if (left instanceof JSONObject && right instanceof JSONObject) {
      JSONObject a = (JSONObject)left, b = (JSONObject)right;
      if (a.length() != b.length()) return false;
      java.util.Iterator<String> keys = a.keys();
      while (keys.hasNext()) {
        String key = keys.next();
        if (!b.has(key) || !sameValue(a.get(key), b.get(key))) return false;
      }
      return true;
    }
    if (left instanceof JSONArray && right instanceof JSONArray) {
      JSONArray a = (JSONArray)left, b = (JSONArray)right;
      if (a.length() != b.length()) return false;
      for (int i = 0; i < a.length(); i++) if (!sameValue(a.get(i), b.get(i))) return false;
      return true;
    }
    return java.util.Objects.equals(left, right);
  }
  private void write(JSONArray next) throws Exception {
    byte[] clear = next.toString().getBytes(StandardCharsets.UTF_8);
    if (clear.length > 262100) throw new IOException("PREVIEW_STORAGE_LIMIT");
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, key());
    FileOutputStream output = file.startWrite();
    try { output.write(cipher.getIV()); output.write(cipher.doFinal(clear)); file.finishWrite(output); }
    catch (Exception error) { file.failWrite(output); throw error; }
    finally { java.util.Arrays.fill(clear, (byte)0); }
  }
}
