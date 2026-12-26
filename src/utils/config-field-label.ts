import { configFieldLabel } from "@/config/configFieldLabels";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";

/** 路径感知的字段标签：仅对同名但语义不同的嵌套字段做特例，其余沿用叶键字典 */
export function fieldLabelForPath(pathStr: string, key: string): string {
	if (pathStr === "navbar.title") return i18n(I18nKey.cfgEdNavTitleLabel);
	return configFieldLabel(key);
}
