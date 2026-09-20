/**
 * XFeHelper — CSP 安全的 Vue 启动器
 *
 * Manifest V3 扩展页的 CSP 为 `script-src 'self'`，禁止 eval / new Function，
 * 而 Vue 2 完整版在 `new Vue({ el })` 时会用 `new Function` 编译 DOM 内模板，
 * 编译被 CSP 拦截后页面只会渲染出一个空注释节点，看起来就是“工具页没有内容”。
 *
 * 构建脚本 scripts/vue-precompile.js 在打包时把每个页面挂载节点的模板预编译
 * 成 render 函数，写入同目录的 vue-render.js（挂到 window.__JH_VUE_TEMPLATES__）。
 * 本文件在 Vue 之上包一层构造器：当页面仍然使用 `new Vue({ el: '#xxx' })`
 * 这种“运行时编译”写法时，自动注入预编译好的 render/staticRenderFns。
 *
 * 页面无需任何改动；自带 render 的页面（如 totp-auth）会被原样放行。
 */
(function () {
    'use strict';

    var NativeVue = window.Vue;
    if (typeof NativeVue !== 'function' || NativeVue.__jhCspSafe) {
        return;
    }

    function resolvePrecompiled(options) {
        if (!options || typeof options !== 'object') {
            return null;
        }
        // 页面自己提供了 render / template 时不做任何干预
        if (options.render || options.template) {
            return null;
        }
        var selector = options.el;
        if (typeof selector !== 'string' || selector.charAt(0) !== '#') {
            return null;
        }
        var registry = window.__JH_VUE_TEMPLATES__;
        if (!registry) {
            return null;
        }
        return registry[selector] || null;
    }

    function JsHelperVue(options) {
        if (!(this instanceof JsHelperVue)) {
            return new JsHelperVue(options);
        }
        var precompiled = resolvePrecompiled(options);
        if (precompiled) {
            options.render = precompiled.render;
            options.staticRenderFns = precompiled.staticRenderFns;
        }
        // 返回真实 Vue 实例，保持 `instanceof Vue`、$mount、Vue.extend 等行为不变
        return new NativeVue(options);
    }

    // 继承 Vue 的静态成员（config / set / use / nextTick 等）与原型链
    Object.setPrototypeOf(JsHelperVue, NativeVue);
    JsHelperVue.prototype = NativeVue.prototype;
    JsHelperVue.__jhCspSafe = true;
    window.Vue = JsHelperVue;
})();
