import { describe, it, expect } from 'vitest';
import {
    isToolOpenable,
    isInPageTool,
    buildToolOpenRequest
} from '../apps/options/tool-open.js';

const OPEN_TYPE = 'open-dynamic-tool';

const makeTool = (extra = {}) => ({
    key: 'json-format',
    name: 'Json美化工具',
    installed: true,
    ...extra
});

describe('tool open helpers', () => {
    describe('isToolOpenable', () => {
        it('accepts installed tools', () => {
            expect(isToolOpenable(makeTool())).toBe(true);
        });

        it('accepts system preinstalled tools even without an install flag', () => {
            expect(isToolOpenable(makeTool({ installed: false, systemInstalled: true }))).toBe(true);
        });

        it('rejects tools that are not installed', () => {
            expect(isToolOpenable(makeTool({ installed: false }))).toBe(false);
            expect(isToolOpenable(makeTool({ installed: false, systemInstalled: false }))).toBe(false);
        });

        it('rejects missing tools', () => {
            expect(isToolOpenable(null)).toBe(false);
            expect(isToolOpenable(undefined)).toBe(false);
            expect(isToolOpenable({})).toBe(false);
        });
    });

    describe('isInPageTool', () => {
        it('detects tools without their own page', () => {
            expect(isInPageTool(makeTool({ noPage: true }))).toBe(true);
        });

        it('treats page tools as normal', () => {
            expect(isInPageTool(makeTool())).toBe(false);
            expect(isInPageTool(makeTool({ noPage: false }))).toBe(false);
            expect(isInPageTool(null)).toBe(false);
        });
    });

    describe('buildToolOpenRequest', () => {
        it('builds a page request for an installed tool', () => {
            expect(buildToolOpenRequest(makeTool(), OPEN_TYPE)).toEqual({
                type: OPEN_TYPE,
                page: 'json-format',
                noPage: false
            });
        });

        it('routes store tools through the dynamic page', () => {
            const request = buildToolOpenRequest(makeTool({ key: 'my-tool', _devTool: true }), OPEN_TYPE);

            expect(request).toEqual({
                type: OPEN_TYPE,
                page: 'dynamic',
                noPage: false,
                query: 'tool=my-tool'
            });
        });

        it('refuses tools without their own page', () => {
            expect(buildToolOpenRequest(makeTool({ noPage: true }), OPEN_TYPE)).toBeNull();
        });

        it('refuses tools that are not installed', () => {
            expect(buildToolOpenRequest(makeTool({ installed: false }), OPEN_TYPE)).toBeNull();
        });

        it('refuses tools without a key', () => {
            expect(buildToolOpenRequest(makeTool({ key: '' }), OPEN_TYPE)).toBeNull();
            expect(buildToolOpenRequest(makeTool({ key: undefined }), OPEN_TYPE)).toBeNull();
        });

        it('refuses missing tools', () => {
            expect(buildToolOpenRequest(null, OPEN_TYPE)).toBeNull();
            expect(buildToolOpenRequest(undefined, OPEN_TYPE)).toBeNull();
        });

        it('passes the message type through untouched', () => {
            expect(buildToolOpenRequest(makeTool(), 'open-page').type).toBe('open-page');
        });

        it('does not mutate the tool', () => {
            const tool = makeTool({ _devTool: true });
            const snapshot = { ...tool };

            buildToolOpenRequest(tool, OPEN_TYPE);

            expect(tool).toEqual(snapshot);
        });
    });
});
