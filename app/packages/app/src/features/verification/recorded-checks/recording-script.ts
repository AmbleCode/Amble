/** Fixed adapter around the installed Apache-2.0 Playwright CLI. No generator implementation. */
export const RECORDING_SCRIPT = String.raw`
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), os = require('node:os');
const [id, rawUrl] = process.argv.slice(1);
if (!/^[a-f0-9]{32}$/.test(id)) process.exit(2);
let url;
try {
  url = new URL(rawUrl);
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || !(['localhost','localhost.','[::1]'].includes(url.hostname) || /^127\.\d+\.\d+\.\d+$/.test(url.hostname) || url.hostname.endsWith('.localhost'))) throw new Error('url');
} catch { console.error('RECORDED_CHECKS_URL_UNSUPPORTED'); process.exit(2); }
const root = fs.realpathSync(process.cwd());
const inside = p => { const r = path.relative(root,p); return r !== '..' && !r.startsWith('..'+path.sep) && !path.isAbsolute(r); };
let directory, statusPath, statusFd, sourceFd, temporary, output;
function regular(p) { const s=fs.lstatSync(p); return s.isFile() && !s.isSymbolicLink() && s.nlink === 1 && inside(fs.realpathSync(p)); }
function status(phase,exitCode) {
  try {
    if (!inside(fs.realpathSync(directory)) || fs.lstatSync(directory).isSymbolicLink() || !regular(statusPath)) return;
    const bytes=Buffer.from(JSON.stringify({version:1,id,phase,exitCode}));
    fs.ftruncateSync(statusFd,0); fs.writeSync(statusFd,bytes,0,bytes.length,0); fs.fsyncSync(statusFd);
  } catch {}
}
try {
  for (const name of ['.amble','.amble/recorded-checks']) {
    const p=path.join(root,name);
    if (!fs.existsSync(p)) fs.mkdirSync(p,{mode:0o700});
    if (fs.lstatSync(p).isSymbolicLink() || !fs.lstatSync(p).isDirectory() || !inside(fs.realpathSync(p))) throw new Error('path');
  }
  const parent=path.join(root,'.amble/recorded-checks');
  if (fs.readdirSync(parent).length >= 32) throw new Error('limit');
  directory=path.join(parent,id); fs.mkdirSync(directory,{mode:0o700});
  statusPath=path.join(directory,'status.json'); statusFd=fs.openSync(statusPath,'wx',0o600);
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
  if (manifest.scripts?.test?.trim() !== 'playwright test' || !(manifest.dependencies?.['@playwright/test'] || manifest.devDependencies?.['@playwright/test'])) throw new Error('setup');
  const cli=fs.realpathSync(require.resolve('@playwright/test/cli',{paths:[root]}));
  if (!inside(cli) || !fs.statSync(cli).isFile()) throw new Error('setup');
  // Playwright rewrites its output filename. Keep that in a fresh OS-private directory;
  // publication writes only the already-open exclusive project inode, never a replaced path.
  sourceFd=fs.openSync(path.join(directory,'recording.spec.ts'),'wx',0o600);
  temporary=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'amble-check-'));
  fs.chmodSync(temporary,0o700);
  output=path.join(temporary,'recording.spec.ts');
  status('recording',null);
  const child=cp.spawn(process.execPath,[cli,'codegen','--browser=chromium','--target=playwright-test','--output',output,url.href],{cwd:root,shell:false,stdio:'inherit',env:{...process.env,PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD:'1'}});
  const deadline=setTimeout(()=>{console.error('RECORDED_CHECKS_TIMEOUT: the 30 minute recording window ended.');child.kill('SIGTERM');},30*60*1000);
  deadline.unref();
  let done=false;
  function finish(code) {
    if (done) return; done=true;
    clearTimeout(deadline);
    let valid=false;
    try {
      const info=fs.lstatSync(output);
      if (info.isFile() && !info.isSymbolicLink() && info.nlink === 1 && info.size > 0 && info.size <= 128*1024) {
        const readFd=fs.openSync(output,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        try {
          const opened=fs.fstatSync(readFd), bytes=Buffer.alloc(128*1024+1);
          const count=fs.readSync(readFd,bytes,0,bytes.length,0);
          if(opened.ino !== info.ino || count !== info.size || fs.fstatSync(readFd).mtimeMs !== opened.mtimeMs) throw new Error('changed');
          fs.writeSync(sourceFd,bytes,0,count,0);fs.fsyncSync(sourceFd);valid=true;
        } finally { fs.closeSync(readFd); }
      }
    } catch {}
    status(code === 0 && valid ? 'finished' : 'failed',Number.isInteger(code)?code:null);
    try { fs.closeSync(statusFd); } catch {}
    try { fs.closeSync(sourceFd); } catch {}
    try { if (!fs.lstatSync(output).isSymbolicLink()) fs.unlinkSync(output); } catch {}
    try { fs.rmdirSync(temporary); } catch {}
    process.exitCode=code === 0 && valid ? 0 : 1;
  }
  child.on('error',()=>finish(null)); child.on('close',finish);
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{ child.kill(signal); });
} catch {
  if (statusFd !== undefined) { status('failed',null); try { fs.closeSync(statusFd); } catch {} }
  if (sourceFd !== undefined) try { fs.closeSync(sourceFd); } catch {}
  if (temporary) { try { if(output && !fs.lstatSync(output).isSymbolicLink())fs.unlinkSync(output); } catch {} try { fs.rmdirSync(temporary); } catch {} }
  console.error('RECORDED_CHECKS_SETUP_UNAVAILABLE: this project needs an installed @playwright/test, Chromium and a plain playwright test script. Review the recorder terminal; nothing was installed.');
  process.exitCode=2;
}
`;
