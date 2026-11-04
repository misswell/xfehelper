import { describe, it, expect } from 'vitest';
import {
    moveToolInOrder,
    applySavedToolOrder,
    parseSavedToolOrder
} from '../apps/static/js/jh-tool-order.js';

describe('tool order helpers', () => {
    describe('moveToolInOrder', () => {
        const order = ['a', 'b', 'c', 'd', 'e'];

        it('moves a tool down to just after the drop target', () => {
            expect(moveToolInOrder(order, 'a', 'c')).toEqual(['b', 'c', 'a', 'd', 'e']);
        });

        it('moves a tool up to just before the drop target', () => {
            expect(moveToolInOrder(order, 'd', 'b')).toEqual(['a', 'd', 'b', 'c', 'e']);
        });

        it('handles moving onto a neighbour', () => {
            expect(moveToolInOrder(order, 'a', 'b')).toEqual(['b', 'a', 'c', 'd', 'e']);
            expect(moveToolInOrder(order, 'b', 'a')).toEqual(['b', 'a', 'c', 'd', 'e']);
        });

        it('moves to the very end and the very front', () => {
            expect(moveToolInOrder(order, 'a', 'e')).toEqual(['b', 'c', 'd', 'e', 'a']);
            expect(moveToolInOrder(order, 'e', 'a')).toEqual(['e', 'a', 'b', 'c', 'd']);
        });

        it('keeps every key exactly once', () => {
            const moved = moveToolInOrder(order, 'c', 'a');
            expect([...moved].sort()).toEqual([...order].sort());
            expect(moved).toHaveLength(order.length);
        });

        it('returns the order untouched for a no-op or unknown key', () => {
            expect(moveToolInOrder(order, 'a', 'a')).toBe(order);
            expect(moveToolInOrder(order, 'a', 'missing')).toBe(order);
            expect(moveToolInOrder(order, 'missing', 'a')).toBe(order);
        });

        it('returns the input untouched for unusable arguments', () => {
            expect(moveToolInOrder(null, 'a', 'b')).toBeNull();
            expect(moveToolInOrder(order, '', 'b')).toBe(order);
            expect(moveToolInOrder(order, 'a', '')).toBe(order);
        });

        it('does not mutate the order it was given', () => {
            const original = ['a', 'b', 'c'];
            moveToolInOrder(original, 'a', 'c');
            expect(original).toEqual(['a', 'b', 'c']);
        });
    });

    describe('applySavedToolOrder', () => {
        it('returns the incoming keys when nothing is saved', () => {
            expect(applySavedToolOrder(['a', 'b'], null)).toEqual(['a', 'b']);
            expect(applySavedToolOrder(['a', 'b'], [])).toEqual(['a', 'b']);
        });

        it('applies the saved order', () => {
            expect(applySavedToolOrder(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
        });

        it('appends tools that are not in the saved order, keeping their order', () => {
            expect(applySavedToolOrder(['a', 'b', 'c', 'd'], ['c', 'a'])).toEqual(['c', 'a', 'b', 'd']);
        });

        it('ignores saved keys that no longer exist', () => {
            expect(applySavedToolOrder(['a', 'b'], ['gone', 'b', 'a'])).toEqual(['b', 'a']);
        });

        it('never duplicates or drops a tool', () => {
            const result = applySavedToolOrder(['a', 'b', 'c'], ['b', 'b', 'a']);
            expect(result).toEqual(['b', 'a', 'c']);
        });

        it('tolerates unusable input', () => {
            expect(applySavedToolOrder(null, ['a'])).toEqual([]);
            expect(applySavedToolOrder(['a'], 'not-an-array')).toEqual(['a']);
        });
    });

    describe('parseSavedToolOrder', () => {
        it('parses a stored JSON array', () => {
            expect(parseSavedToolOrder('["b","a"]')).toEqual(['b', 'a']);
        });

        it('returns null for anything unusable', () => {
            expect(parseSavedToolOrder(null)).toBeNull();
            expect(parseSavedToolOrder('')).toBeNull();
            expect(parseSavedToolOrder('{bad json')).toBeNull();
            expect(parseSavedToolOrder('{"a":1}')).toBeNull();
            expect(parseSavedToolOrder('[]')).toBeNull();
            expect(parseSavedToolOrder('[""]')).toBeNull();
        });

        it('drops non-string entries instead of trusting storage', () => {
            expect(parseSavedToolOrder('["a",1,null,"b",{}]')).toEqual(['a', 'b']);
        });
    });
});
