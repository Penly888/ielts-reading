// 雅思阅读练习 — 应用逻辑
// 数据来源：data.js (window.PASSAGES, window.QUESTIONS)
// 支持题型：
//   detail  -> tfng(判断) / fill(填空) / choice(选择)：段落内 ABCD 位置标注 + 翻译 + 作答
//   heading -> 标题匹配：读段 → 写中文梗概(chunking) → 选标题 → 提交看翻译+答案
//   matching-> 匹配题：读题干+答案段落 → 选匹配项 → 提交看答案+解析

(function () {
  "use strict";

  const state = {
    passageId: null,
    questions: [],
    currentIndex: 0,
    pickedPosition: null,   // 细节题：用户选的 A/B/C/D 位置
    userAnswer: null,       // tfng 的 T/F/NG、fill 文字、heading/matching 的选项 label、choice 时=位置
    userTranslation: "",
    submitted: false,
    homeMode: "type"        // "type" 按题型组合分组 / "passage" 按篇目平铺
  };

  // 题型 -> 大类标签（tfng 与 ynng 合并为「判断题」）
  const TYPE_MAP = { tfng: "判断题", ynng: "判断题", fill: "填空题", choice: "选择题", heading: "标题题", matching: "匹配题" };
  const TYPE_ORDER = ["判断题", "填空题", "选择题", "标题题", "匹配题"];
  // 大类标签 -> 内部题型（用于「按单一题型」进入篇章时只做该类题）
  const TYPE_TO_TYPES = {
    "判断题": ["tfng", "ynng"],
    "填空题": ["fill"],
    "选择题": ["choice"],
    "标题题": ["heading"],
    "匹配题": ["matching"]
  };

  function passageTypeLabels(passageId) {
    const types = [...new Set(QUESTIONS.filter((q) => q.passage_id === passageId).map((q) => q.type))];
    const labels = [...new Set(types.map((t) => TYPE_MAP[t]))];
    labels.sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
    return labels;
  }

  function groupPassagesByType() {
    const map = {};
    PASSAGES.forEach((p) => {
      const key = passageTypeLabels(p.id).join(" + ");
      (map[key] = map[key] || []).push(p);
    });
    return Object.entries(map).sort((a, b) => {
      const ka = a[0].split(" + "), kb = b[0].split(" + ");
      for (let i = 0; i < Math.min(ka.length, kb.length); i++) {
        const d = TYPE_ORDER.indexOf(ka[i]) - TYPE_ORDER.indexOf(kb[i]);
        if (d) return d;
      }
      return ka.length - kb.length;
    });
  }

  // 按单一题型分组：每个篇目会出现在它所包含的每一种题型下
  function groupPassagesBySingleType() {
    return TYPE_ORDER
      .map((t) => [t, PASSAGES.filter((p) => passageTypeLabels(p.id).includes(t))])
      .filter(([, ps]) => ps.length > 0);
  }

  // 需要段落内 ABCD 点击的题型（heading 不需要：它是标题匹配）
  function isMarkerType(t) { return t === "tfng" || t === "ynng" || t === "fill" || t === "choice" || t === "matching"; }
  // 需要"翻译/梗概"文本区的题型（matching/ynng 选填即可）
  function needsTranslation(t) { return t !== "matching" && t !== "ynng"; }

  // ========== 首页 ==========
  function makeGrid() {
    const g = document.createElement("div");
    g.className = "card-grid";
    return g;
  }

  function typeQuestionCount(passageId, filterType) {
    if (!filterType) return PASSAGES.find((p) => p.id === passageId).question_count;
    const allowed = TYPE_TO_TYPES[filterType] || [];
    return QUESTIONS.filter((q) => q.passage_id === passageId && allowed.includes(q.type)).length;
  }

  function makePassageCard(p, filterType) {
    const card = document.createElement("div");
    card.className = "passage-card-item";
    card.innerHTML = `
      <h3>${p.title}</h3>
      <div class="meta">${p.book} · ${p.subtitle || ""}</div>
      <span class="badge">${typeQuestionCount(p.id, filterType)} 题</span>
    `;
    card.addEventListener("click", () => startPassage(p.id, filterType));
    return card;
  }

  function renderHome() {
    const list = document.getElementById("passage-list");
    list.innerHTML = "";
    if (state.homeMode === "passage") {
      const grid = makeGrid();
      PASSAGES.forEach((p) => grid.appendChild(makePassageCard(p)));
      list.appendChild(grid);
    } else if (state.homeMode === "single") {
      groupPassagesBySingleType().forEach(([type, ps]) => {
        const section = document.createElement("div");
        section.className = "type-section";
        const h = document.createElement("h2");
        h.textContent = type;
        section.appendChild(h);
        const grid = makeGrid();
        ps.forEach((p) => grid.appendChild(makePassageCard(p, type)));
        section.appendChild(grid);
        list.appendChild(section);
      });
    } else {
      groupPassagesByType().forEach(([combo, ps]) => {
        const section = document.createElement("div");
        section.className = "type-section";
        const h = document.createElement("h2");
        h.textContent = combo;
        section.appendChild(h);
        const grid = makeGrid();
        ps.forEach((p) => grid.appendChild(makePassageCard(p)));
        section.appendChild(grid);
        list.appendChild(section);
      });
    }
    showScreen("home");
  }

  function showScreen(name) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.getElementById(name).classList.add("active");
    window.scrollTo({ top: 0 });
  }

  // ========== 进入篇目 ==========
  function startPassage(passageId, filterType) {
    state.passageId = passageId;
    let qs = QUESTIONS.filter((q) => q.passage_id === passageId);
    if (filterType) {
      const allowed = TYPE_TO_TYPES[filterType] || [];
      qs = qs.filter((q) => allowed.includes(q.type));
    }
    state.questions = qs;
    state.currentIndex = 0;
    renderQuestion();
    showScreen("quiz");
  }

  // ========== 渲染题目 ==========
  function renderQuestion() {
    const q = state.questions[state.currentIndex];
    const passage = PASSAGES.find((p) => p.id === state.passageId);

    document.getElementById("q-passage").textContent = passage.title;
    document.getElementById("q-progress").textContent =
      `第 ${state.currentIndex + 1} / ${state.questions.length} 题`;
    document.getElementById("passage-title").textContent = passage.book;
    document.getElementById("q-text").textContent = `Q${state.currentIndex + 1}. ${q.question}`;

    // 题类型标签
    const typeTag = document.getElementById("q-type");
    if (typeTag) typeTag.textContent = typeLabel(q.type);

    // 重置状态
    state.pickedPosition = null;
    state.userAnswer = null;
    state.userTranslation = "";
    state.submitted = false;
    document.getElementById("translation").value = "";
    document.getElementById("feedback").classList.add("hidden");
    document.getElementById("feedback").innerHTML = "";
    document.getElementById("next-btn").classList.add("hidden");
    document.getElementById("submit-btn").disabled = false;

    // 提示语按题型调整
    const posHint = document.getElementById("pos-hint");
    posHint.classList.add("hidden");
    if (isMarkerType(q.type)) {
      posHint.textContent = "请在原文中点击 A / B / C / D 你认为最贴近题干的定位句（正确的只有一个）";
      posHint.classList.remove("hidden");
    } else if (q.type === "heading") {
      posHint.textContent = "读下面这段，先用中文写出梗概，再从右侧/下方标题列表里选一个最合适的。";
      posHint.classList.remove("hidden");
    }

    // 翻译/梗概 标签
    const tLabel = document.getElementById("translation-label");
    const tArea = document.getElementById("translation");
    if (q.type === "heading") {
      tLabel.textContent = q.summary_hint || "用中文写出这段的梗概（训练 chunking）：";
      tArea.placeholder = "用一两句话概括这段在讲什么…";
    } else if (q.type === "matching") {
      tLabel.textContent = "（可选）把你刚选中的定位句翻译成中文：";
      tArea.placeholder = "选填：这句讲了什么…";
    } else if (q.type === "ynng") {
      tLabel.textContent = "（可选）把你刚选中的句子翻译成中文：";
      tArea.placeholder = "选填：这句讲了什么…";
    } else {
      tLabel.textContent = "请把刚选中的句子翻译成中文：";
      tArea.placeholder = "在这里写中文翻译…";
    }

    renderPassageBody(q);
    renderAnswerArea(q);
  }

  function typeLabel(t) {
    return ({ tfng: "判断题", ynng: "判断题(Y/N)", fill: "填空题", choice: "选择题", heading: "标题题", matching: "匹配题" })[t] || "";
  }

  function renderPassageBody(q) {
    const body = document.getElementById("passage-body");
    body.innerHTML = "";
    const segs = q.paragraph_segments || [];
    const passage = PASSAGES.find((p) => p.id === q.passage_id);
    const paras = (passage && passage.paragraphs) ? passage.paragraphs : [];
    const usableParas = paras.filter((para) => (para.en || "").trim().length > 20);

    // 统一以 candidate_markers 为准：3-4 个候选句嵌进原文。
    const cands = q.candidate_markers || [];
    if (cands.length >= 2 && usableParas.length > 0) {
      renderCandidateMarkers(body, q, usableParas, cands);
      return;
    }

    // 旧兼容：paragraph_segments 自带 marker（少量题目）
    if (segs.length && segs.some((s) => (s.text || "").trim() !== "")) {
      renderSegments(body, q, segs);
      return;
    }

    // 兜底：整篇渲染
    if (usableParas.length > 0) {
      renderFullPassage(body, usableParas);
    } else {
      const note = document.createElement("div");
      note.className = "passage-missing";
      note.textContent = "（本篇暂无完整原文，请根据已给出的题干与选项作答。）";
      body.appendChild(note);
    }
  }

  // 把 candidate_markers 嵌进 passage 原文（按 paragraph_index + sentence 定位）
  function renderCandidateMarkers(body, q, paras, cands) {
    // 按 paragraph_index 分组
    const byP = {};
    cands.forEach((c) => {
      (byP[c.paragraph_index] = byP[c.paragraph_index] || []).push(c);
    });
    paras.forEach((para, pIdx) => {
      const pEl = document.createElement("p");
      pEl.className = "para";
      if (para.label && para.label !== "intro") {
        const lbl = document.createElement("span");
        lbl.className = "para-label";
        lbl.textContent = para.label;
        pEl.appendChild(lbl);
      }
      const text = (para.en || "").trim();
      const here = (byP[pIdx] || []).slice().sort((a, b) =>
        text.indexOf(a.sentence) - text.indexOf(b.sentence)
      );
      // 拆分：每个 candidate 占 text 的一段时间
      let cursor = 0;
      here.forEach((c) => {
        const at = text.indexOf(c.sentence, cursor);
        if (at < 0) return; // 找不到就跳过
        // cursor 之前
        if (at > cursor) {
          const before = text.slice(cursor, at);
          pEl.appendChild(document.createTextNode(before));
        }
        // candidate span（带 A/B/C/D 标签）
        const span = document.createElement("span");
        span.className = "candidate-marker";
        span.dataset.label = c.label;
        span.dataset.sentence = c.sentence;
        const pill = document.createElement("span");
        pill.className = "candidate-pill";
        pill.textContent = c.label;
        span.appendChild(pill);
        const txt = document.createElement("span");
        txt.className = "candidate-text";
        txt.textContent = c.sentence;
        span.appendChild(txt);
        if (state.pickedPosition === c.label) span.classList.add("selected");
        span.addEventListener("click", () => onPickPosition(c.label, span));
        pEl.appendChild(span);
        cursor = at + c.sentence.length;
      });
      if (cursor < text.length) {
        pEl.appendChild(document.createTextNode(text.slice(cursor)));
      }
      body.appendChild(pEl);
    });
    // 题目段为空但还有 candidate 时也兜底
    if (body.children.length === 0) {
      renderFullPassage(body, paras);
    }
  }

  // 仅渲染单个目标段，并在段落内高亮 anchor sentence（题对应的关键句）
  function renderTargetParagraph(body, para, q) {
    const pEl = document.createElement("p");
    pEl.className = "para focused";
    if (para.label && para.label !== "intro") {
      const lbl = document.createElement("span");
      lbl.className = "para-label";
      lbl.textContent = para.label;
      pEl.appendChild(lbl);
    }
    const anchor = q.anchor_sentence;
    const text = para.en || "";
    if (anchor && anchor.length >= 6 && text.indexOf(anchor) >= 0) {
      const at = text.indexOf(anchor);
      const before = text.slice(0, at);
      const hit = text.slice(at, at + anchor.length);
      const after = text.slice(at + anchor.length);
      const span = document.createElement("span");
      span.innerHTML =
        escapeHtml(before).replace(/\n/g, "<br>") +
        '<mark class="anchor-sentence">' + escapeHtml(hit) + '</mark>' +
        escapeHtml(after).replace(/\n/g, "<br>");
      pEl.appendChild(span);
    } else {
      const span = document.createElement("span");
      span.innerHTML = escapeHtml(text).replace(/\n/g, "<br>");
      pEl.appendChild(span);
    }
    // 顶部小标签：提示这是定位段
    const hint = document.createElement("div");
    hint.className = "para-hint";
    hint.textContent = "— 本题定位段 —";
    body.appendChild(hint);
    body.appendChild(pEl);
    // 底部导航：上一段 / 下一段 / 查看整篇
    const nav = document.createElement("div");
    nav.className = "para-nav";
    const passage = PASSAGES.find((p) => p.id === q.passage_id);
    const allParas = (passage && passage.paragraphs) || [];
    const idx = allParas.indexOf(para);
    if (idx > 0) {
      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "ghost-btn";
      prevBtn.textContent = `← 上一段（${allParas[idx - 1].label || "intro"}）`;
      prevBtn.addEventListener("click", () => {
        q.paragraph_index = idx - 1;
        renderPassageBody(q);
      });
      nav.appendChild(prevBtn);
    }
    if (idx >= 0 && idx < allParas.length - 1) {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "ghost-btn";
      nextBtn.textContent = `下一段（${allParas[idx + 1].label || "p" + (idx + 2)}）→`;
      nextBtn.addEventListener("click", () => {
        q.paragraph_index = idx + 1;
        renderPassageBody(q);
      });
      nav.appendChild(nextBtn);
    }
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "ghost-btn";
    allBtn.textContent = "查看完整原文";
    allBtn.addEventListener("click", () => {
      q._show_full = true;
      const body2 = document.getElementById("passage-body");
      body2.innerHTML = "";
      const allParas2 = (passage && passage.paragraphs) || [];
      const usable2 = allParas2.filter((para) => (para.en || "").trim().length > 20);
      renderFullPassage(body2, usable2);
      const restoreNav = document.createElement("div");
      restoreNav.className = "para-nav";
      const back = document.createElement("button");
      back.type = "button";
      back.className = "ghost-btn";
      back.textContent = "回到定位段";
      back.addEventListener("click", () => {
        delete q._show_full;
        renderPassageBody(q);
      });
      restoreNav.appendChild(back);
      body2.appendChild(restoreNav);
    });
    nav.appendChild(allBtn);
    body.appendChild(nav);
  }

  function renderSegments(body, q, segs) {
    segs.forEach((seg) => {
      if (seg.type === "text") {
        const span = document.createElement("span");
        span.className = "text";
        span.innerHTML = escapeHtml(seg.text).replace(/\n/g, "<br>");
        body.appendChild(span);
      } else if (seg.type === "marker") {
        if (isMarkerType(q.type)) {
          const m = document.createElement("span");
          m.className = "marker";
          m.dataset.label = seg.label;
          m.innerHTML = `<span class="pill">${seg.label}</span>${escapeHtml(seg.text)}`;
          m.addEventListener("click", () => onPickPosition(seg.label, m));
          body.appendChild(m);
        } else {
          const m = document.createElement("span");
          m.className = "marker-static";
          m.innerHTML = escapeHtml(seg.text);
          body.appendChild(m);
        }
      }
    });
  }

  function renderFullPassage(body, paras) {
    paras.forEach((para) => {
      const pEl = document.createElement("p");
      pEl.className = "para";
      if (para.label && para.label !== "intro") {
        const lbl = document.createElement("span");
        lbl.className = "para-label";
        lbl.textContent = para.label;
        pEl.appendChild(lbl);
      }
      const txt = document.createElement("span");
      txt.innerHTML = escapeHtml(para.en).replace(/\n/g, "<br>");
      pEl.appendChild(txt);
      body.appendChild(pEl);
    });
  }

  function onPickPosition(label, el) {
    if (state.submitted) return;
    state.pickedPosition = label;
    document.querySelectorAll("#passage-body .marker, #passage-body .candidate-marker").forEach((m) => m.classList.remove("selected"));
    el.classList.add("selected");
  }

  function renderAnswerArea(q) {
    const area = document.getElementById("answer-area");
    area.innerHTML = "";
    if (q.type === "tfng" || q.type === "ynng") {
      const defaults = q.type === "tfng"
        ? ["TRUE", "FALSE", "NOT GIVEN"]
        : ["YES", "NO", "NOT GIVEN"];
      const opts = q.options || defaults;
      const row = document.createElement("div");
      row.className = "choice-row";
      opts.forEach((opt) => row.appendChild(makeChoiceBtn(opt, () => {
        if (state.submitted) return;
        state.userAnswer = opt;
        row.querySelectorAll(".choice-btn").forEach((b) => b.classList.remove("selected"));
        event.currentTarget.classList.add("selected");
      })));
      area.appendChild(row);
    } else if (q.type === "fill") {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "text-answer";
      input.placeholder = "请填入英文单词（ONE WORD ONLY）";
      input.addEventListener("input", () => { state.userAnswer = input.value; });
      area.appendChild(input);
      input.focus();
    } else if (q.type === "choice") {
      const note = document.createElement("div");
      note.className = "note";
      note.textContent = "本题为选择题：点击上方原文中的 A / B / C / D 即完成作答，并把它翻译成中文。";
      area.appendChild(note);
    } else if (q.type === "heading") {
      const wrap = document.createElement("div");
      wrap.className = "heading-list";
      const cap = document.createElement("div");
      cap.className = "answer-caption";
      cap.textContent = "List of headings：";
      wrap.appendChild(cap);
      (q.headings_list || []).forEach((h) => {
        const m = h.match(/^\s*([ivxlcdmIVXLCDM]+)\b/);
        const label = m ? m[1].toLowerCase() : h.trim();
        const btn = makeChoiceBtn(h, () => {
          if (state.submitted) return;
          state.userAnswer = label;
          wrap.querySelectorAll(".choice-btn").forEach((b) => b.classList.remove("selected"));
          event.currentTarget.classList.add("selected");
        });
        wrap.appendChild(btn);
      });
      area.appendChild(wrap);
    } else if (q.type === "matching") {
      const wrap = document.createElement("div");
      wrap.className = "choice-grid";
      wrap.style.gridTemplateColumns = (q.options || []).length === 3 ? "1fr" : "repeat(2, 1fr)";
      const cap = document.createElement("div");
      cap.className = "answer-caption";
      cap.textContent = "选项（请选择与之匹配的一项）：";
      wrap.appendChild(cap);
      (q.options || []).forEach((o) => {
        const btn = makeChoiceBtn(`${o.label}. ${o.text}`, () => {
          if (state.submitted) return;
          state.userAnswer = o.label;
          wrap.querySelectorAll(".choice-btn").forEach((b) => b.classList.remove("selected"));
          event.currentTarget.classList.add("selected");
        });
        wrap.appendChild(btn);
      });
      area.appendChild(wrap);
    }
  }

  function makeChoiceBtn(text, onClick) {
    const btn = document.createElement("button");
    btn.className = "choice-btn";
    btn.type = "button";
    btn.textContent = text;
    btn.addEventListener("click", onClick);
    return btn;
  }

  // ========== 提交 ==========
  document.getElementById("submit-btn").addEventListener("click", onSubmit);

  function onSubmit() {
    if (state.submitted) return;
    const q = state.questions[state.currentIndex];

    // 校验
    if (isMarkerType(q.type) && !state.pickedPosition) {
      alert("请先在原文中点击 A / B / C / D 选一个定位。");
      return;
    }
    if ((q.type === "tfng" || q.type === "ynng") && !state.userAnswer) {
      alert(q.type === "ynng" ? "请选择 YES / NO / NOT GIVEN。" : "请选择 TRUE / FALSE / NOT GIVEN。");
      return;
    }
    if (q.type === "fill" && !state.userAnswer.trim()) {
      alert("请填入答案单词。");
      return;
    }
    if (q.type === "heading" && !state.userAnswer) {
      alert("请选择一个标题。");
      return;
    }
    if (q.type === "matching" && !state.userAnswer) {
      alert("请选择匹配项。");
      return;
    }
    if (needsTranslation(q.type) && !document.getElementById("translation").value.trim()) {
      alert(q.type === "heading" ? "请先写中文梗概。" : "请把你选中的句子翻译成中文。");
      return;
    }

    state.userTranslation = document.getElementById("translation").value.trim();
    state.submitted = true;
    document.getElementById("submit-btn").disabled = true;

    showFeedback(q);
  }

  function showFeedback(q) {
    // 找正确标签：优先 candidate_markers；回退到旧 paragraph_segments
    const correctLabel = q.correct_marker_label
      || q.paragraph_segments.find((s) => s.type === "marker" && s.is_correct)?.label;

    // 高亮正确/错选位置
    const allMarkers = document.querySelectorAll(
      "#passage-body .marker, #passage-body .candidate-marker"
    );
    allMarkers.forEach((m) => {
      const label = m.dataset.label;
      if (label === correctLabel) m.classList.add("correct-reveal");
      else if (label === state.pickedPosition && label !== correctLabel) m.classList.add("wrong-reveal");
    });

    // 判定
    let posOk = null, ansOk = null, allOk = false, verdictText = "", verdictCls = "bad";
    if (q.type === "tfng") {
      ansOk = normalizeAnswer(state.userAnswer, "tfng") === normalizeAnswer(q.answer, "tfng");
      posOk = state.pickedPosition === correctLabel;
      allOk = ansOk && posOk;
      verdictText = allOk ? "✓ 定位 + 答案都正确！"
        : (posOk ? "定位对了，但答案错。" : (ansOk ? "答案对了，但定位偏了。" : "定位和答案都偏了，再看看原文。"));
      verdictCls = allOk ? "ok" : "bad";
    } else if (q.type === "fill") {
      ansOk = state.userAnswer.trim().toLowerCase() === String(q.answer).toLowerCase();
      posOk = state.pickedPosition === correctLabel;
      allOk = ansOk && posOk;
      verdictText = allOk ? "✓ 定位 + 填空都正确！"
        : (posOk ? "定位对了，但填空错。" : (ansOk ? "填空对了，但定位偏了。" : "定位和填空都偏了。"));
      verdictCls = allOk ? "ok" : "bad";
    } else if (q.type === "choice") {
      posOk = state.pickedPosition === correctLabel;
      allOk = posOk;
      verdictText = posOk ? "✓ 选项 + 定位正确！" : "选项/定位偏了，再看原文。";
      verdictCls = posOk ? "ok" : "bad";
    } else if (q.type === "heading") {
      ansOk = String(state.userAnswer).trim().toLowerCase() === String(q.answer).trim().toLowerCase();
      allOk = ansOk;
      verdictText = ansOk ? "✓ 标题选对了！" : "标题选错了，看下方参考。";
      verdictCls = ansOk ? "ok" : "bad";
    } else if (q.type === "matching") {
      ansOk = String(state.userAnswer).trim().toLowerCase() === String(q.answer).trim().toLowerCase();
      allOk = ansOk;
      verdictText = ansOk ? "✓ 匹配正确！" : "匹配错了，看下方参考。";
      verdictCls = ansOk ? "ok" : "bad";
    } else if (q.type === "ynng") {
      ansOk = normalizeAnswer(state.userAnswer, "tfng") === normalizeAnswer(q.answer, "tfng");
      allOk = ansOk;
      verdictText = ansOk ? "✓ 判断正确！" : "判断错了，看下方参考。";
      verdictCls = ansOk ? "ok" : "bad";
    }

    const fb = document.getElementById("feedback");
    fb.classList.remove("hidden");
    fb.innerHTML = "";

    const verdict = document.createElement("div");
    verdict.className = "verdict " + verdictCls;
    verdict.textContent = verdictText;
    fb.appendChild(verdict);

    const dl = document.createElement("dl");
    if (q.type === "choice") {
      addKV(dl, "你选的选项", state.pickedPosition, posOk ? "ok" : "bad");
      addKV(dl, "正确选项", correctLabel);
    } else if (q.type === "tfng" || q.type === "fill") {
      addKV(dl, "你选的定位", state.pickedPosition, posOk ? "ok" : "bad");
      addKV(dl, "正确位置", correctLabel);
      if (q.type === "tfng") addKV(dl, "你的答案", state.userAnswer, ansOk ? "ok" : "bad");
      else addKV(dl, "你的填空", state.userAnswer || "（空）", ansOk ? "ok" : "bad");
      addKV(dl, "正确答案", q.answer);
    } else if (q.type === "heading") {
      addKV(dl, "你选的标题", state.userAnswer, ansOk ? "ok" : "bad");
      addKV(dl, "正确标题", q.answer);
    } else if (q.type === "matching") {
      addKV(dl, "你的匹配", state.userAnswer, ansOk ? "ok" : "bad");
      addKV(dl, "正确匹配", q.answer);
    } else if (q.type === "ynng") {
      addKV(dl, "你的判断", state.userAnswer, ansOk ? "ok" : "bad");
      addKV(dl, "正确判断", q.answer);
    }
    fb.appendChild(dl);

    // 用户写的文本（翻译 / 梗概 / 理解）
    if (state.userTranslation) {
      const ub = document.createElement("div");
      ub.className = "user-text-block";
      const cap = q.type === "heading" ? "你的中文梗概：" : "你的翻译：";
      ub.innerHTML = `<div class="block-cap">${cap}</div><div>${escapeHtml(state.userTranslation)}</div>`;
      fb.appendChild(ub);
    }

    // 参考答案 / 翻译 / 解析
    const ref = document.createElement("div");
    ref.className = "ref-translation";
    const refCap = q.type === "heading" ? "段落中文翻译 + 标题解析：" : (q.type === "matching" ? "解析：" : "参考答案：");
    ref.innerHTML = `<b>${refCap}</b><br>${escapeHtml(q.translation_zh)}`;
    fb.appendChild(ref);

    document.getElementById("next-btn").classList.remove("hidden");
  }

  function addKV(dl, k, v, cls) {
    const dt = document.createElement("dt"); dt.textContent = k;
    const dd = document.createElement("dd");
    if (cls === "ok") dd.innerHTML = `<span class="user-ok">${escapeHtml(v)}</span>`;
    else if (cls === "bad") dd.innerHTML = `<span class="user-wrong">${escapeHtml(v)}</span>`;
    else dd.textContent = v;
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  function normalizeAnswer(s, type) {
    if (s == null) return "";
    let v = String(s).trim();
    if (type === "tfng") {
      v = v.toUpperCase().replace(/\s+/g, "");
      if (v === "T" || v === "TRUE" || v === "YES") return "TRUE";
      if (v === "F" || v === "FALSE" || v === "NO") return "FALSE";
      if (v === "NG" || v === "NOTGIVEN" || v === "NOT GIVEN") return "NOT GIVEN";
      return v;
    }
    return v.toLowerCase();
  }

  // ========== 下一题 / 退出 ==========
  document.getElementById("next-btn").addEventListener("click", () => {
    if (state.currentIndex + 1 < state.questions.length) {
      state.currentIndex++;
      renderQuestion();
    } else {
      if (confirm("已完成全部题目，返回首页？")) renderHome();
    }
  });
  document.getElementById("back-btn").addEventListener("click", () => {
    if (confirm("退出本次练习？进度不会保存。")) renderHome();
  });

  // ========== 工具 ==========
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[c]);
  }

  // ========== 启动 ==========
  document.querySelectorAll(".toggle-bar .toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.homeMode = btn.dataset.mode;
      document.querySelectorAll(".toggle-bar .toggle").forEach((b) => b.classList.toggle("active", b === btn));
      renderHome();
    });
  });

  renderHome();
})();
