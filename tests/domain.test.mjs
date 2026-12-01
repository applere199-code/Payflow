import test from 'node:test';
import assert from 'node:assert/strict';

import { computeTotals, periodRange, bucketKeys, EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../dist/server/domain.js';
import {
  PLANS,
  PLAN_IDS,
  COMPARISON,
  normalizePlan,
  planLimits,
  metricLimit,
  formatLimit,
} from '../dist/server/plans.js';

test('computeTotals calcule lignes, sous-total, TVA et total', () => {
  const result = computeTotals([
    { description: 'Prestation', quantity: 2, unitPrice: 100, taxRate: 20 },
    { description: 'Support', quantity: 1, unitPrice: 50, taxRate: 10 },
  ]);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].lineTotal, 200);
  assert.equal(result.items[1].lineTotal, 50);
  assert.equal(result.subtotal, 250);
  assert.equal(result.taxTotal, 45);
  assert.equal(result.total, 295);
});

test('computeTotals renvoie des zéros sur une facture sans ligne', () => {
  const result = computeTotals([]);
  assert.deepEqual(result.items, []);
  assert.equal(result.subtotal, 0);
  assert.equal(result.taxTotal, 0);
  assert.equal(result.total, 0);
});

test('periodRange respecte les bornes et la granularité de chaque période', () => {
  const expected = {
    '7d': { days: 7, granularity: 'day' },
    '30d': { days: 30, granularity: 'day' },
    '3m': { days: 90, granularity: 'month' },
    '6m': { days: 182, granularity: 'month' },
    '12m': { days: 365, granularity: 'month' },
  };
  for (const [period, spec] of Object.entries(expected)) {
    const range = periodRange(period);
    assert.equal(range.days, spec.days, `durée ${period}`);
    assert.equal(range.granularity, spec.granularity, `granularité ${period}`);
    assert.match(range.from, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(range.to, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(range.from <= range.to, `bornes cohérentes ${period}`);
  }
});

test('bucketKeys produit un point par jour ou par mois', () => {
  assert.deepEqual(bucketKeys('2026-01-01', '2026-01-03', 'day'), ['2026-01-01', '2026-01-02', '2026-01-03']);
  assert.deepEqual(bucketKeys('2026-01-15', '2026-03-10', 'month'), ['2026-01', '2026-02', '2026-03']);
});

test('les limites du plan FREE sont celles annoncées sur la page Tarifs', () => {
  const free = planLimits('free');
  assert.equal(free.price, 0);
  assert.equal(free.maxInvoices, 1);
  assert.equal(free.maxClients, 1);
  assert.equal(free.maxExpenses, 1);
  assert.equal(free.maxTransactions, 3);
  assert.equal(free.maxPdfDownloads, 1);
  assert.equal(free.maxInvoiceEdits, 1);
  assert.equal(free.maxDevices, 1);
  assert.equal(free.maxSessions, 1);
  assert.equal(free.historyDays, 7);
});

test('les tarifs et limites de PRO et BUSINESS MAX sont exacts', () => {
  assert.equal(PLANS.pro.price, 20.99);
  assert.equal(PLANS.pro.maxDevices, 3);
  assert.equal(PLANS.pro.maxSessions, 2);
  assert.equal(PLANS.business.price, 30.99);
  assert.equal(PLANS.business.maxDevices, 10);
  assert.equal(PLANS.business.maxSessions, 5);
  assert.equal(PLAN_IDS.length, 3);
});

test('metricLimit renvoie la limite du plan et l’illimité pour les offres payantes', () => {
  assert.equal(metricLimit('free', 'invoices'), 1);
  assert.equal(metricLimit('free', 'transactions'), 3);
  assert.equal(metricLimit('pro', 'invoices'), Infinity);
  assert.equal(metricLimit('business', 'clients'), Infinity);
  assert.equal(formatLimit(3), '3');
  assert.equal(formatLimit(Infinity), '∞');
});

test('normalizePlan retombe sur FREE pour toute valeur inconnue', () => {
  assert.equal(normalizePlan('pro'), 'pro');
  assert.equal(normalizePlan('business'), 'business');
  assert.equal(normalizePlan('enterprise'), 'free');
  assert.equal(normalizePlan(undefined), 'free');
});

test('le tableau comparatif couvre les trois offres', () => {
  assert.ok(COMPARISON.length >= 30, 'le comparatif doit lister toutes les fonctionnalités');
  for (const row of COMPARISON) {
    assert.equal(typeof row.label, 'string');
    assert.ok(row.label.length > 0);
    for (const key of ['free', 'pro', 'business']) {
      assert.ok(key in row, `colonne ${key} manquante pour « ${row.label} »`);
    }
  }
});

test('les catégories de dépenses et moyens de paiement sont exposés au front', () => {
  assert.ok(EXPENSE_CATEGORIES.length >= 5);
  assert.deepEqual(PAYMENT_METHODS, ['transfer', 'card', 'cash', 'check', 'direct_debit', 'other']);
});
