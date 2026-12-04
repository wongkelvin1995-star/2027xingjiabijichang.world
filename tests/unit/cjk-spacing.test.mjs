// 构建后中文空格整理（scripts/cjk-spacing.mjs）的规则测试
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { tidyCjkSpacing } from '../../scripts/cjk-spacing.mjs';

const tidy = (html) => tidyCjkSpacing(html).html;

describe('删除中文之间由模板插值产生的空格', () => {
  test('中文与中文、左括号之间', () => {
    assert.equal(tidy('<p>以 灵动云「拂风」为例</p>'), '<p>以灵动云「拂风」为例</p>');
    assert.equal(tidy('<p>其中 灵动云 写明相关信息</p>'), '<p>其中灵动云写明相关信息</p>');
    assert.equal(tidy('<p>大佬云「初云·进阶版」 也只有月付价</p>'), '<p>大佬云「初云·进阶版」也只有月付价</p>');
  });
  test('句末全角标点之后', () => {
    assert.equal(tidy('<p>才追上年付价。 如果只用了 10 个月</p>'), '<p>才追上年付价。如果只用了 10 个月</p>');
    assert.equal(tidy('<p>折合 ¥15.17/月。 ¥182 ÷ ¥19</p>'), '<p>折合 ¥15.17/月。¥182 ÷ ¥19</p>');
    assert.equal(tidy('<p>只有 1 家：灵动云。 飞猫云、 FLYV 没有</p>'), '<p>只有 1 家：灵动云。飞猫云、FLYV 没有</p>');
  });
  test('返回删除的处数', () => {
    assert.equal(tidyCjkSpacing('<p>以 无忧 为例。 另外</p>').removed, 3);
  });
});

describe('保留应有的空格', () => {
  test('中文与英文、数字之间', () => {
    const html = '<p>共 20 条，数据日期 2026-12-03；其中 FLYV 进阶方案，每月 300 GB</p>';
    assert.equal(tidy(html), html);
  });
  test('间隔号、箭头、乘号等排版符号两侧', () => {
    const html = '<caption>（共 11 条） · 按每 GB 成本排序</caption><p>乘风（Riding） → 破风</p><p>月付 × 12</p>';
    assert.equal(tidy(html), html);
  });
  test('跨元素的空格（链接两侧）不在同一文本节点里', () => {
    const html = '<p>评分怎么算，见 <a href="/methodology/">评估标准</a> 页。</p>';
    assert.equal(tidy(html), html);
  });
  test('标签属性、脚本、样式、代码与注释不改动', () => {
    const html = '<img alt="香港 台湾 节点"><script type="application/ld+json">{"a":"中 文。 测试"}</script><style>.a::after{content:"中 文"}</style><code>中 文</code><pre>中 文</pre><!-- 中 文 -->';
    assert.equal(tidy(html), html);
  });
});
