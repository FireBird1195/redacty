import { expect, test } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

const ADDRESS = 'Flat 12, Example Residency, Lane 4, Kothrud, Pune, Maharashtra 411038';

test('an address with no label is found by its real PIN code, all three lines', async ({ page }) => {
  await openFixture(page, '29-courier-note.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  const addresses = panel.getByTestId('category-address');
  await expect(addresses.getByText(ADDRESS, { exact: true })).toBeVisible();
  await expect(addresses).toContainText('PIN code matches the town');
  // The name line above it is not part of the address.
  await expect(addresses).not.toContainText(FAKE.name);
  // An order number and a batch number that happen to be real PIN codes are left alone.
  await expect(panel.getByText('560034')).toHaveCount(0);
  await expect(panel.getByText('411001')).toHaveCount(0);

  // Accepting it covers all three lines.
  await panel.getByRole('button', { name: `Redact ${ADDRESS}` }).click();
  const boxes = page.getByTestId('redaction-box');
  await expect(boxes).toHaveCount(3);
  const ys = await boxes.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(new Set(ys.map(Math.round)).size).toBe(3);
});
