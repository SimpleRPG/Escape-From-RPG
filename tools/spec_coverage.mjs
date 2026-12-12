// spec_coverage.mjs — 仕様列挙から検証項目を自動生成する汎用エンジン。
//
// なぜ必要か（2026-12-12、武器モーション潰れの見逃し）:
//   検証スクリプトは書かれたチェックしか実行しない。判定側の
//   チェックはあってもモーション側のチェック項目自体が無ければ、
//   モーションが3種類に潰れていても全PASSになる。欠けを埋めるのは
//   人がチェックを思いついて足すことではなく、スクリプトが仕様の
//   列挙（family一覧・クラス一覧・パターン一覧…）と実装・検証の
//   対応を突き合わせて、不足しているチェックを自分で生やすこと。
//   きりあ指示:「そのかけをそらちゃんじゃなくてスクリプトがうめにいくの」
//
// 使い方:
//   const checks = generateChecks([
//     {
//       name: "family",                 // 軸の名前
//       keys: ["dash", "swing", ...],   // 仕様から機械的に列挙したキー
//       facets: [                       // 各キーに要求する対応の面
//         {
//           name: "motionDefined",
//           // key に対応があれば true、欠けていれば問題の説明文字列。
//           check: key => ...,
//           appliesTo: key => true,     // 省略時は全キーに適用
//           exempt: { swing: "理由" },  // 明示的な免除（理由必須）
//         },
//       ],
//     },
//   ]);
//   const result = runGeneratedChecks(checks);
//
// 新しい family / クラス / パターンが仕様表に増えれば、その分の
// チェックが自動で増える。対応（判定・モーション・必殺技・意味
// チェック等）を決め忘れれば、増えたチェックがFAILになる。
// 免除は理由つきで宣言したものだけが通り、仕様から消えたキーへの
// 免除（陳腐化した免除）はそれ自体がFAILになる。無言の欠けと
// 宣言された例外を区別するのがこのエンジンの仕事。

export function generateChecks(axes) {
  const checks = [];
  for (const axis of axes) {
    const keys = [...axis.keys];
    const keySet = new Set(keys);
    for (const facet of axis.facets) {
      // 陳腐化した免除: 仕様に無いキーへの免除は、例外の宣言が
      // 実態から離れた印なのでチェックとして生やしてFAILにする。
      for (const exemptKey of Object.keys(facet.exempt || {})) {
        if (!keySet.has(exemptKey)) {
          checks.push({
            id: `${axis.name}:${exemptKey}:${facet.name}:stale-exemption`,
            axis: axis.name, key: exemptKey, facet: facet.name,
            run: () =>
              `exemption for "${exemptKey}" is stale: not in ${axis.name} spec`,
          });
        }
      }
      for (const key of keys) {
        if (facet.appliesTo && !facet.appliesTo(key)) continue;
        const reason = facet.exempt?.[key];
        if (reason !== undefined) {
          checks.push({
            id: `${axis.name}:${key}:${facet.name}:exempt`,
            axis: axis.name, key, facet: facet.name,
            run: () =>
              String(reason).trim()
                ? true
                : `exemption for "${key}" has no reason`,
          });
          continue;
        }
        checks.push({
          id: `${axis.name}:${key}:${facet.name}`,
          axis: axis.name, key, facet: facet.name,
          run: () => facet.check(key),
        });
      }
    }
  }
  return checks;
}

export function runGeneratedChecks(checks) {
  const problems = [];
  const byAxis = new Map();
  for (const check of checks) {
    const stat = byAxis.get(check.axis) || { generated: 0, failed: 0 };
    stat.generated++;
    let result;
    try {
      result = check.run();
    } catch (e) {
      result = `threw: ${e?.message || e}`;
    }
    if (result !== true) {
      stat.failed++;
      problems.push(`${check.id} — ${result}`);
    }
    byAxis.set(check.axis, stat);
  }
  return {
    generated: checks.length,
    passed: checks.length - problems.length,
    failed: problems.length,
    problems,
    byAxis,
  };
}
