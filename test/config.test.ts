import { expect, it } from 'vitest';
import { loadConfig, parseConfig } from '../src/config';

const watch = { id: 'tpe-waw', from: 'TPE', to: 'WAW', outbound: '2027-03-12', return: '2027-03-20' };

it('fills defaults', () => {
  const c = parseConfig({ watches: [watch] });
  expect(c.currency).toBe('TWD');
  expect(c.rule).toEqual({ type: 'percentile', percentile: 10 });
  expect(c.watches[0].label).toBe('TPE → WAW');
});

it('rejects bad airports, dates and duplicate ids', () => {
  expect(() => parseConfig({ watches: [{ ...watch, from: 'taipei' }] })).toThrow(/from/);
  expect(() => parseConfig({ watches: [{ ...watch, return: '2027-03-01' }] })).toThrow(/before/);
  expect(() => parseConfig({ watches: [watch, watch] })).toThrow(/duplicate/);
  expect(() => parseConfig({ watches: [watch], rule: { type: 'magic' } })).toThrow(/rule/);
});

it('accepts several airports and one-way trips', () => {
  const c = parseConfig({ watches: [{ id: 'khh-tyo', from: 'KHH', to: 'NRT,HND', outbound: '2027-02-05' }] });
  expect(c.watches[0].return).toBeUndefined();
});

it('prefers FLIGHT_WATCHES_JSON over watches.json', () => {
  const c = loadConfig({ FLIGHT_WATCHES_JSON: JSON.stringify({ watches: [watch] }) });
  expect(c.watches.map((w) => w.id)).toEqual(['tpe-waw']);
});

it('ships a valid example watches.json', () => {
  expect(loadConfig({}).watches.length).toBeGreaterThan(0);
});
