import { describe, expect, it } from "vitest";
import { ZH_LABELS } from "@/config/configFieldLabels";
import { ZH_TW_LABELS } from "@/config/configFieldLabels_zh_tw";

// 常见简体独用字（均与繁体字不同码位，繁体标签里不应出现）
const SIMPLIFIED_ONLY =
	/[设页门见讠钅车马风贝长问间关导栏键链宽缩项级组线统编辑输触选单档据库]/;

describe("ZH_TW_LABELS 繁体字段标签", () => {
	it("与简体 ZH_LABELS 键集合完全一致", () => {
		expect(Object.keys(ZH_TW_LABELS).sort()).toEqual(
			Object.keys(ZH_LABELS).sort(),
		);
	});

	it("关键字段与分区 titleField 为繁体用词", () => {
		expect(ZH_TW_LABELS.navbar).toBe("導航欄");
		expect(ZH_TW_LABELS.pages).toBe("頁面開關");
		expect(ZH_TW_LABELS.title).toBe("站點標題");
	});

	it("全部标签不含常见简体独用字", () => {
		const offenders = Object.entries(ZH_TW_LABELS).filter(([, v]) =>
			SIMPLIFIED_ONLY.test(v),
		);
		expect(offenders).toEqual([]);
	});
});
