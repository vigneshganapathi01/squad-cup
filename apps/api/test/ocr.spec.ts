import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { imageKind, OcrService } from '../src/ocr/ocr.service';

describe('screenshot upload', () => {
  it('accepts only real PNG, JPG and WebP files (by their first bytes)', () => {
    assert.equal(imageKind(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'png');
    assert.equal(imageKind(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'jpeg');
    assert.equal(imageKind(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1')), 'webp');
    assert.equal(imageKind(Buffer.from('<svg onload=alert(1)>')), null);
    assert.equal(imageKind(Buffer.from('GIF89a')), null);
  });

  it('finds each rank’s team from its players and shows the exact registered name', () => {
    const svc = new OcrService(null as never, null as never);
    const roster = [
      { id: 'tA', code: 'FF-0001', name: 'Alpha', players: [
        { uid: '1', name: 'Jd.kuttyy!', slot: 1 }, { uid: '2', name: 'Jd.hitlerr!', slot: 2 },
        { uid: '3', name: 'Jd.yashh!', slot: 3 }, { uid: '4', name: 'INF SINGLE!!', slot: 4 }] },
      { id: 'tB', code: 'FF-0002', name: 'Bravo', players: [
        { uid: '5', name: 'TL.HYBRID07', slot: 1 }, { uid: '6', name: '7SGOD♨', slot: 2 },
        { uid: '7', name: '7SVENOM♨', slot: 3 }, { uid: '8', name: 'SREE.HXZ', slot: 4 }] },
    ];
    const p = (name: string, kills = 1) => ({ name, conf: 0.95, kills });
    const out = svc.link(
      [
        { rank: 1, players: [p('Jd.kuttyy!'), p('Jd.hitlerr!'), p('Jd.yashh!'), p('INF SINGLE!!')] },
        { rank: 2, players: [p('TL.HYBRID07'), p('7SVENOM'), p('SREE.HXZ'), p('Jd.yashh!')] },
        { rank: 3, players: [p('Nobody Here')] },
      ],
      roster,
    );
    assert.equal(out.teams[0].team?.name, 'Alpha');
    assert.equal(out.teams[0].sure, true);
    assert.deepEqual(out.teams[0].players.map((x) => !!x.link), [true, true, true, true]);
    assert.equal(out.teams[1].team?.name, 'Bravo');
    assert.equal(out.teams[1].players[1].link?.ign, '7SVENOM♨'); // decoration set aside, exact name shown
    // a name registered for another team is not linked, and is flagged
    assert.equal(out.teams[1].players[3].link, null);
    assert.deepEqual(out.teams[1].players[3].alsoIn.map((x) => x?.name), ['Alpha']);
    assert.equal(out.teams[2].team, null);
    assert.deepEqual(out.totals, { ranks: 3, found: 2, players: 9 });
  });
});
