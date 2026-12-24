import { describe, expect, it } from 'vitest';
import { configProblems, expectedSdk, headTags, SDK_URLS, TARGETS } from '../../scripts/platforms.mjs';
import { crc32, createZip, readZip } from '../../scripts/lib/zip.mjs';

describe('platform build metadata', () => {
  it('injects only the selected platform SDK into index.html', () => {
    const env = (platform: string, extra: Record<string, string> = {}) => ({ VITE_PLATFORM: platform, ...extra });
    const tagsFor = (platform: Parameters<typeof headTags>[0], extra: Record<string, string> = {}) =>
      headTags(platform, env(platform, extra))
        .map((t) => t.attrs?.src ?? t.children ?? '')
        .join('\n');
    const allUrls = Object.values(SDK_URLS);
    const cases: [Parameters<typeof headTags>[0], Record<string, string>, string[]][] = [
      ['crazygames', {}, []],
      ['crazygames', { VITE_CRAZYGAMES_LAUNCH: 'full' }, [SDK_URLS.crazygames]],
      ['crazygames', { VITE_CRAZYGAMES_SDK: 'true' }, [SDK_URLS.crazygames]],
      ['gamepix', {}, [SDK_URLS.gamepix]],
      ['poki', {}, [SDK_URLS.poki]],
      ['gamedistribution', {}, []],
      ['itch', {}, []],
      ['web', {}, []],
    ];
    for (const [platform, extra, expected] of cases) {
      const html = tagsFor(platform, extra);
      for (const url of allUrls) expect(html.includes(url), `${platform} ${url}`).toBe(expected.includes(url));
    }
    // GamePix config must come before its SDK
    const gp = headTags('gamepix', env('gamepix'));
    expect(gp[0].children).toContain("lifecycle: 'manual'");
    expect(gp[1].attrs?.src).toBe(SDK_URLS.gamepix);
    expect(expectedSdk('gamedistribution', {}).bundle).toEqual([SDK_URLS.gamedistribution]);
  });

  it('requires a GameDistribution id and never accepts the local platform', () => {
    expect(configProblems('gamedistribution', { VITE_GD_GAME_ID: '' })).toHaveLength(1);
    expect(configProblems('gamedistribution', { VITE_GD_GAME_ID: 'abc 123' })).toHaveLength(1);
    expect(configProblems('gamedistribution', { VITE_GD_GAME_ID: 'abc123' })).toEqual([]);
    expect(configProblems('local', {})).toHaveLength(1);
    expect(configProblems('poki', { VITE_PLATFORM: 'gamepix' })).toHaveLength(1);
    expect(configProblems('crazygames', { VITE_CRAZYGAMES_LAUNCH: 'premium' })).toHaveLength(1);
  });

  it('has a unique dist folder per target and CrazyGames Basic as the default target', () => {
    const ids = TARGETS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(TARGETS[0]).toMatchObject({ id: 'crazygames', env: { VITE_CRAZYGAMES_LAUNCH: 'basic' } });
    expect(TARGETS.find((t) => t.platform === ('local' as string))).toBeUndefined();
  });
});

describe('zip writer', () => {
  it('round-trips files with index.html at the root', () => {
    const entries = [
      { name: 'index.html', data: Buffer.from('<!doctype html><title>x</title>') },
      { name: 'assets/a.js', data: Buffer.from('console.log(1);'.repeat(200)) },
      { name: 'assets/ü.bin', data: Buffer.from([0, 1, 2, 3]) },
    ];
    const read = readZip(createZip(entries));
    expect(read.map((e) => e.name)).toEqual(entries.map((e) => e.name));
    for (const [i, e] of read.entries()) {
      expect(e.crcOk).toBe(true);
      expect(e.data.equals(entries[i].data)).toBe(true);
    }
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
  });

  it('rejects unsafe entry names', () => {
    for (const name of ['/abs.js', '../up.js', 'a\\b.js']) expect(() => createZip([{ name, data: Buffer.from('') }])).toThrow();
  });
});
