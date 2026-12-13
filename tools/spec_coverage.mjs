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
//
// 面カタログ（2026-12-13「形全部見れるようにして」）:
//   バッググリッドの下段見切れは、幅の面はあっても高さの面自体が
//   無かった。面を省略すると、その欠けはチェック一覧のどこにも
//   現れない。そこで generateChecks(axes, { facetCatalog }) では
//   ドメインごとに要求する面（定義・挙動・表示・幅・高さ・意味…）
//   をカタログで宣言し、各軸は facet.covers で「どの面を満たすか」
//   を示す。カタログの面を満たす facet が無く、理由つき免除
//   （axis.facetExemptions）も無ければ、欠けた面そのものが
//   チェックとして生成されてFAILになる。軸の追加・面の省略・
//   陳腐化した面免除・キー/面/軸の重複・空の軸も全部FAIL。
//   coverageMatrix() は軸×面の表（covered/exempt/missing）を返し、
//   --list で形全体を目で見られるようにする。
//   注意: covers は「その面のチェックが存在する」宣言であり、
//   意味の充足そのものではない。意味は各 facet の実測と
//   semanticVerification 面（意味チェックの存在）で別に見る。

// 軸×面カタログの表。status: covered（満たす facet あり）/
// exempt（理由つき免除）/ missing（欠け。生成チェックがFAILにする）。
export function coverageMatrix(axes, facetCatalog = {}) {
  const rows = [];
  for (const axis of axes) {
    const required = facetCatalog[axis.domain] || [];
    for (const meta of required) {
      const covering = (axis.facets || [])
        .filter(f => (f.covers || []).includes(meta))
        .map(f => f.name);
      const exemption = axis.facetExemptions?.[meta];
      rows.push({
        axis: axis.name, domain: axis.domain || null, facet: meta,
        status: covering.length ? "covered"
          : exemption !== undefined ? "exempt" : "missing",
        covering, exemption: exemption ?? null,
      });
    }
  }
  return rows;
}

export function generateChecks(axes, options = {}) {
  const facetCatalog = options.facetCatalog || null;
  const checks = [];
  const axisNames = new Set();
  for (const axis of axes) {
    const keys = [...axis.keys];
    const keySet = new Set(keys);
    const shape = (id, run) => checks.push({
      id: `${axis.name}:*:${id}`, axis: axis.name, key: "*", facet: id, run,
    });
    // 軸そのものの形: 重複・空・面の重複/未定義は無言で素通りさせない。
    if (axisNames.has(axis.name))
      shape("duplicate-axis", () => `axis "${axis.name}" is declared twice`);
    axisNames.add(axis.name);
    if (!keys.length)
      shape("empty-axis", () =>
        `axis "${axis.name}" enumerates no keys (enumeration broke or ` +
        `the spec vanished; an empty axis passes everything silently)`);
    if (keySet.size !== keys.length)
      shape("duplicate-keys", () =>
        `axis "${axis.name}" has duplicate keys: ` +
        keys.filter((k, i) => keys.indexOf(k) !== i).join(","));
    const facetNames = new Set();
    for (const facet of axis.facets || []) {
      if (facetNames.has(facet.name))
        shape(`duplicate-facet:${facet.name}`, () =>
          `facet "${facet.name}" is declared twice on axis "${axis.name}"`);
      facetNames.add(facet.name);
      if (typeof facet.check !== "function")
        shape(`facet-without-check:${facet.name}`, () =>
          `facet "${facet.name}" on axis "${axis.name}" has no check function`);
    }
    if (facetCatalog) {
      const required = facetCatalog[axis.domain];
      if (!required) {
        shape("unknown-domain", () =>
          `axis "${axis.name}" domain "${axis.domain}" is not in the ` +
          `facet catalog (declare the domain and its required facets; ` +
          `an unclassified axis has invisible missing facets)`);
      } else {
        for (const row of coverageMatrix([axis], facetCatalog)) {
          if (row.status === "missing")
            shape(`missing-facet:${row.facet}`, () =>
              `axis "${axis.name}" has no facet covering "${row.facet}" ` +
              `and no declared exemption (add a check for this facet, ` +
              `or declare facetExemptions.${row.facet} with a reason; ` +
              `omitting a facet must not make the gap invisible)`);
          else if (row.status === "exempt")
            shape(`exempt-facet:${row.facet}`, () =>
              String(row.exemption).trim() ? true
                : `facet exemption "${row.facet}" on axis ` +
                  `"${axis.name}" has no reason`);
        }
        for (const meta of Object.keys(axis.facetExemptions || {})) {
          const row = coverageMatrix([axis], facetCatalog)
            .find(r => r.facet === meta);
          if (!row || row.status === "covered")
            shape(`stale-facet-exemption:${meta}`, () =>
              `facet exemption "${meta}" on axis "${axis.name}" is ` +
              `stale (not required for domain "${axis.domain}", or ` +
              `already covered by a facet)`);
        }
        for (const facet of axis.facets || []) {
          if (!(facet.covers || []).length)
            shape(`facet-without-covers:${facet.name}`, () =>
              `facet "${facet.name}" on axis "${axis.name}" declares ` +
              `no covers (which catalog facet it satisfies is invisible)`);
          for (const meta of facet.covers || [])
            if (!required.includes(meta))
              shape(`unknown-covers:${facet.name}:${meta}`, () =>
                `facet "${facet.name}" claims to cover "${meta}", ` +
                `which domain "${axis.domain}" does not require ` +
                `(typo would silently leave the real facet missing)`);
        }
      }
    }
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
