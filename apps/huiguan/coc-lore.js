/* 公开构建的手写占位配置：不含数据库导出、技能说明、组织名录或美术文件。 */
window.COC_LORE = {
  systems: [
    { value: "御灵·金", glyph: "金" },
    { value: "御灵·木", glyph: "木" },
    { value: "御灵·水", glyph: "水" },
    { value: "御灵·火", glyph: "火" },
    { value: "御灵·土", glyph: "土" },
    { value: "御灵·风", glyph: "风", canon: false, caveat: "沿用既有系别，设定待核。" },
    { value: "生灵", glyph: "生" },
    { value: "造物", glyph: "造" },
    { value: "空间", glyph: "空" },
    { value: "心灵", glyph: "心" },
    { value: "锁御", glyph: "锁" },
    { value: "合璧", glyph: "合" },
    { value: "未定", glyph: "未" }
  ],
  realms: [
    { key: "qi", name: "练气", addCap: 20 },
    { key: "foundation", name: "筑基", addCap: 40 },
    { key: "golden", name: "金丹", addCap: 60 },
    { key: "nascent", name: "元婴", addCap: 80 },
    { key: "deity", name: "化神", addCap: 100 },
    { key: "tribulation", name: "渡劫", addCap: 120 }
  ],
  placeholder: { levelMp: { "初阶": 2, "中阶": 4, "高阶": 7, "自创": 5, "合璧": 8, "禁忌": 10 } }
};
