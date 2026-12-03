// Publish the game to the AWS Lightsail server: build, upload, install, set up HTTPS, restart.
// Usage: npm run deploy:aws            (serves uzpoly.pp.ua, www.uzpoly.pp.ua and the free <ip>.sslip.io name)
//        DOMAIN=play.example.com npm run deploy:aws   (another domain, after pointing its A records at the server IP)
// Needs: AWS CLI signed in (aws login), plus the ssh, scp and tar commands that ship with Windows 10/11.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const REGION = 'ap-southeast-2'; // the only Region this AWS project may use
const INSTANCE = 'mahalla-maydoni';
const STATIC_IP = 'mahalla-maydoni-ip';
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...opts });
const aws = (...args) => JSON.parse(run('aws', [...args, '--region', REGION, '--output', 'json']));
const step = (s) => console.log(`\n== ${s}`);

const ip = aws('lightsail', 'get-static-ip', '--static-ip-name', STATIC_IP).staticIp.ipAddress;
const domain = process.env.DOMAIN || 'uzpoly.pp.ua';
// Caddy gets an HTTPS certificate for each name; the sslip.io name keeps old invite links working
const names = [domain, `www.${domain}`, `${ip.replaceAll('.', '-')}.sslip.io`];
console.log(`Server ${ip}, site https://${domain}`);

step('Allow SSH from this computer only');
const myIp = (await (await fetch('https://checkip.amazonaws.com')).text()).trim();
if (!/^\d+\.\d+\.\d+\.\d+$/.test(myIp)) throw new Error(`Could not read this computer's public IP: ${myIp}`);
run('aws', ['lightsail', 'put-instance-public-ports', '--region', REGION, '--instance-name', INSTANCE, '--port-infos',
  'fromPort=80,toPort=80,protocol=tcp,cidrs=0.0.0.0/0,ipv6Cidrs=::/0',
  'fromPort=443,toPort=443,protocol=tcp,cidrs=0.0.0.0/0,ipv6Cidrs=::/0',
  `fromPort=22,toPort=22,protocol=tcp,cidrs=${myIp}/32`]);

step('Get a temporary SSH key from Lightsail');
const access = aws('lightsail', 'get-instance-access-details', '--instance-name', INSTANCE, '--protocol', 'ssh').accessDetails;
const keyDir = join(homedir(), '.ssh');
mkdirSync(keyDir, { recursive: true });
const key = join(keyDir, 'mahalla_lightsail');
writeFileSync(key, access.privateKey, { mode: 0o600 });
writeFileSync(`${key}-cert.pub`, `${access.certKey}\n`);
if (process.platform === 'win32') run('icacls', [key, '/inheritance:r', '/grant:r', `${process.env.USERNAME}:F`]); // OpenSSH refuses keys others can read
const sshOpts = ['-i', key, '-o', `CertificateFile=${key}-cert.pub`, '-o', 'StrictHostKeyChecking=accept-new', '-o', 'BatchMode=yes'];
const ssh = (script) => execFileSync('ssh', [...sshOpts, `ubuntu@${ip}`, 'bash -s'], { input: script, stdio: ['pipe', 'inherit', 'inherit'] });

step('Build the client');
run(process.execPath, ['scripts/build-client.mjs'], { stdio: 'inherit' });

step('Pack and upload');
// relative paths only: a Windows drive letter ("C:") is read as a remote host by tar and scp
rmSync('dist/mahalla-bundle.tgz', { force: true });
run('tar', ['-czf', 'dist/mahalla-bundle.tgz', 'dist/client', 'src/server', 'src/shared', 'assets', 'package.json', 'package-lock.json']);
execFileSync('scp', [...sshOpts, 'mahalla-bundle.tgz', `ubuntu@${ip}:/tmp/mahalla-bundle.tgz`], { cwd: 'dist', stdio: 'inherit' });

step('Install, configure HTTPS and restart on the server');
for (const n of names) if (!/^[a-z0-9.-]+$/i.test(n)) throw new Error(`Bad domain: ${n}`);
ssh(`set -euo pipefail
dpkg -s libatomic1 >/dev/null 2>&1 || sudo DEBIAN_FRONTEND=noninteractive apt-get install -y libatomic1 >/dev/null
cd /opt/mahalla
rm -rf dist src assets package.json package-lock.json
tar -xzf /tmp/mahalla-bundle.tgz && rm /tmp/mahalla-bundle.tgz
/usr/local/bin/npm ci --omit=dev --no-audit --no-fund --loglevel=error
printf '%s {\\n\\tencode gzip\\n\\treverse_proxy 127.0.0.1:3000\\n}\\n' '${names.join(', ')}' | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo systemctl reload caddy || sudo systemctl restart caddy
sudo systemctl restart mahalla
for i in $(seq 1 30); do curl -fsS http://127.0.0.1:3000/healthz >/dev/null 2>&1 && break; sleep 1; done
curl -fsS http://127.0.0.1:3000/healthz && echo ' <- game server healthy'
`);

step('Check the public site');
for (let i = 0; i < 30; i++) {
  try {
    const r = await fetch(`https://${domain}/healthz`);
    if (r.ok) { console.log(`Live: https://${domain}`); process.exit(0); }
  } catch { /* certificate may still be issuing */ }
  await new Promise(r => setTimeout(r, 3000));
}
console.error(`The server runs, but https://${domain} did not answer yet. The HTTPS certificate can take a minute; try again shortly.`);
process.exit(1);
