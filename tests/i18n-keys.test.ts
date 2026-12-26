import { describe, expect, it } from "vitest";
import Key from "@/i18n/i18nKey";
import { en } from "@/i18n/languages/en";
import { ja } from "@/i18n/languages/ja";
import { ru } from "@/i18n/languages/ru";
import { zh_CN } from "@/i18n/languages/zh_CN";
import { zh_TW } from "@/i18n/languages/zh_TW";

/**
 * 五种界面语言的 i18n 键完整性。
 *
 * i18n() 在当前语言缺键时会回落到 zh_CN 文案（见 i18n/translation.ts），
 * 于是任何漏翻的键在非中文界面都会直接显示简体中文 —— 也就是「中文残留」。
 * 这里锁住：五种语言的键集合必须与 I18nKey 枚举完全一致且值非空。
 */
const LANGS = { en, ja, ru, zh_CN, zh_TW } as const;
const ALL_KEYS = Object.values(Key) as string[];

describe("i18n 五语言键完整性", () => {
	for (const [lang, dict] of Object.entries(LANGS)) {
		it(`${lang} 覆盖全部 I18nKey 且无空值`, () => {
			const record = dict as Record<string, string>;
			const missing = ALL_KEYS.filter((key) => {
				const value = record[key];
				return typeof value !== "string" || value.trim() === "";
			});
			expect(missing).toEqual([]);
		});
	}

	it("zh_TW 与 zh_CN 的键集合一致（繁体不能漏键回落简体）", () => {
		const zhCnKeys = Object.keys(zh_CN).sort();
		const zhTwKeys = Object.keys(zh_TW).sort();
		expect(zhTwKeys).toEqual(zhCnKeys);
	});
});
