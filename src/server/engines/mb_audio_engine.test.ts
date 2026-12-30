import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { pickUploadedBgmTrack } from './mb_audio_engine';

const BGM_DIR = path.resolve(process.cwd(), 'storage', 'audio', 'bgm');

test('pickUploadedBgmTrack matches all 6 copyright-free documentary BGM moods reliably', () => {
  const cases: Array<[string, string]> = [
    ['wallstreet_obsidian 1998 crash panic bailout ltcm', 'bgm_01_crisis_crash_tension.mp3'],
    ['noir_dossier scam fraud audit investigation', 'bgm_02_investigation_fraud_dossier.mp3'],
    ['empires corporate boardroom dynasty global', 'bgm_03_empires_corporate_boardroom.mp3'],
    ['india dalal street mumbai bse harshad mehta', 'bgm_04_india_dalal_mumbai_twilight.mp3'],
    ['historical archive vintage heritage 1929 setup', 'bgm_05_archive_heritage_piano.mp3'],
    ['outro cta reflective takeaway resolution', 'bgm_06_outro_cta_resolution.mp3'],
  ];

  for (const [moodHint, expectedFile] of cases) {
    const picked = pickUploadedBgmTrack(BGM_DIR, `seed:${expectedFile}`, moodHint);
    assert.ok(picked, `Expected a BGM file for mood "${moodHint}"`);
    assert.equal(path.basename(picked), expectedFile, `Wrong BGM for mood "${moodHint}"`);
  }
});

test('pickUploadedBgmTrack avoids BGM track clustering across consecutive wallstreet_obsidian episodes', () => {
  const recent: string[] = [];
  const chosenTracks: string[] = [];
  for (let i = 0; i < 12; i++) {
    const picked = pickUploadedBgmTrack(
      BGM_DIR,
      `${i + 1}:Episode ${i + 1}`,
      'wallstreet_obsidian 1998 tension crisis empires dossier',
      { diversifyPoolSize: 4, recentTracks: recent.slice(0, 4) }
    );
    assert.ok(picked);
    const file = path.basename(picked);
    if (recent.length > 0) {
      assert.notEqual(file, recent[0], `Track ${file} repeated back-to-back on episode ${i + 1}`);
    }
    chosenTracks.push(file);
    recent.unshift(file);
  }
  const uniqueTracks = new Set(chosenTracks);
  assert.ok(uniqueTracks.size >= 4, `Expected at least 4 distinct BGM tracks across 12 renders, got ${uniqueTracks.size}`);
});

