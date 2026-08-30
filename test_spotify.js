import fs from 'node:fs';

async function test() {
  try {
    const url = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGo261lh';
    console.log('Fetching playlist as Googlebot:', url);
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    console.log('Status:', res.status);
    const text = await res.text();
    console.log('Length:', text.length);
    console.log('Contains Shape of You:', text.includes('Shape of You'));
    console.log('Contains Ed Sheeran:', text.includes('Ed Sheeran'));
    
    fs.writeFileSync('temp.html', text, 'utf-8');
    console.log('Saved to temp.html');
  } catch (err) {
    console.error(err);
  }
}
test();
