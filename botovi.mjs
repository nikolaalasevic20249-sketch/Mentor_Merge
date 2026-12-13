import { chromium } from 'playwright';
import fs from 'fs';

const URL = 'http://localhost:3000';
const run = Date.now();
const greske = [];
const browser = await chromium.launch();

async function korisnik(ime) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => greske.push(`${ime} JS: ${e.message}`));
  page.on('response', r => {
    if (r.status() >= 400) greske.push(`${ime} HTTP ${r.status()}: ${r.url()}`);
  });
  // prilagodi nazive stranica i polja svom sajtu
  await page.goto(`${URL}/register`);
  await page.fill('[name=email]', `${ime}-${run}@test.local`);
  await page.fill('[name=password]', 'Test1234!');
  await page.click('button[type=submit]');
  await page.waitForURL(u => !u.pathname.includes('register'));
  return { page, context };
}

async function par(i) {
  let korak = 'registracija', u, m;
  try {
    u = await korisnik(`ucenik${i}`);
    m = await korisnik(`mentor${i}`);

    korak = 'učenik objavljuje';
    const naslov = `Treba mi pomoć ${run}-${i}`;
    await u.page.goto(`${URL}/nova-objava`);
    await u.page.fill('[name=title]', naslov);
    await u.page.click('button[type=submit]');
    await u.page.getByText(naslov).waitFor();

    korak = 'mentor šalje zahtev';
    await m.page.goto(`${URL}/objave`);
    await m.page.getByText(naslov).click();
    await m.page.getByRole('button', { name: 'Pošalji zahtev' }).click();

    korak = 'učenik prihvata';
    await u.page.goto(`${URL}/zahtevi`);
    await u.page.getByRole('button', { name: 'Prihvati' }).first().click();
    console.log(`par ${i} OK`);
  } catch (e) {
    greske.push(`par ${i}, korak "${korak}": ${e.message.split('\n')[0]}`);
    console.log(`par ${i} PAO (${korak})`);
  } finally {
    await u?.context.close();
    await m?.context.close();
  }
}

for (let s = 0; s < 50; s += 5) {
  await Promise.all([0, 1, 2, 3, 4].map(k => par(s + k)));
}
fs.writeFileSync('izvestaj.txt', greske.join('\n') || 'Nema grešaka');
await browser.close();