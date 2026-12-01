"use strict";

document.addEventListener("DOMContentLoaded", setup_videotome);

const VIDEOTOME = {
  data: {},
  lines: [],
  passages: new Map(),
  commands: new Map(),
};

function SET_COMMAND(id, stall, action) {
  VIDEOTOME.commands.set(id, (args) => { action(args); return stall });
}

SET_COMMAND("wait", true, () => {});
SET_COMMAND("stop", true, () => VIDEOTOME.lines = []);
SET_COMMAND("sound", false, (id) => PLAY_SOUND(id));
SET_COMMAND("music", false, (id) => PLAY_MUSIC(id));
SET_COMMAND("jump", false, (id) => JUMP(id));
SET_COMMAND("clearscreen", false, () => CLEAR());
SET_COMMAND("background", false, (id) => SET_BACKGROUND(id));

function SET_BACKGROUND(id) {
  ENGINE.view.style.backgroundImage = `url(${IMAGES.get(id) ?? ""})`;
}

function PUSH_TEXT(text, classes) {
  const element = html("span", { class: ["text", ...classes].join(" ") });
  element.innerHTML = text;
  PUSH_ELEMENT(element);
}

function PUSH_ELEMENT(element) {
  VIDEOTOME.container.append(element);
  VIDEOTOME.container.firstChild.remove();
}

function CLEAR() {
  VIDEOTOME.container.replaceChildren(html("div"), html("div"), html("div"));
}

async function ADVANCE() {
  // run lines until returns true
  let line;
  do line = VIDEOTOME.lines.shift();
  while (line && !await RUN_LINE(line))
}

function JUMP(label) {
  for (const passage of VIDEOTOME.passages.values()) {
    const index = passage.findIndex(line => line.label == label);
    if (index < 0) continue;
    VIDEOTOME.lines = [...passage.slice(index+1)];
    return;
  }
}

function JUMP_PASSAGE(passage) {
  VIDEOTOME.lines = [...VIDEOTOME.passages.get(passage)];
}

async function RUN_LINE(line) {
  if (line.choice) {
    PUSH_CHOICE(line.choice);
    return true;
  }
  if (line.script)
    return await async_eval(line.script);
  if (line.command)
    return VIDEOTOME.commands.get(line.command.toLowerCase())(line.input);
  if (line.text != null || line.escape) {
    PUSH_TEXT(line.text, line.classes);
    return true;
  }

  return false;
}

async function setup_videotome() {
  // find passages
  for (const element of document.querySelectorAll(`[type="text/videotome"]`))
    VIDEOTOME.passages.set(element.id, PARSEDS.get(element.id));

  // setup html and controls
  const autoButton = html("button", {}, html("img", { src: "assets/chevron-double-down.svg" }));
  VIDEOTOME.container = html("section", { id: "container" });
  VIDEOTOME.controls = html("section", { id: "controls" }, autoButton);

  ENGINE.view.append(VIDEOTOME.container);
  ENGINE.full.append(VIDEOTOME.controls);

  // click/hold to advance
  VIDEOTOME.autoTimer = new VariableInterval(500);
  VIDEOTOME.autoTimer.addEventListener("trigger", () => ADVANCE());
  
  const auto = new HoldableButton();
  auto.addEventListener("pressed", () => VIDEOTOME.autoTimer.start());
  auto.addEventListener("released", () => VIDEOTOME.autoTimer.cancel());
  
  auto.bindElement(autoButton);
  auto.bindElement(VIDEOTOME.container);

  for (const key of ["ArrowRight", " ", "Enter"])
    auto.bindKey(key);

  // auto mode speed sliding mod
  window.addEventListener("pointermove", (event) => {
    const rect = VIDEOTOME.container.getBoundingClientRect();
    const px = Math.min(rect.right, Math.max(event.clientX, rect.left));
    const u = 1 - (px - rect.left) / rect.width * 2;

    VIDEOTOME.autoTimer.setInterval(500 + u * 250);
  });

  // run starting passage
  CLEAR();
  JUMP_PASSAGE("passages/main");

  // advance immediately on enter
  ENGINE.loadingDialog.addEventListener("close", () => ADVANCE());
}

add_grammar("grammars/videotome", String.raw`
{{
  function convert(lines) {
    return [
      { label: "start" },
      ...lines.slice(1).filter(filter).flatMap(expand),
      { command: "jump", input: "start" },
    ];
  }

  function filter(line) {
    return line && Object.values(line).filter(value => value).length > 0;
  }
  
  function expand(line) {
  	const lines = [];
    const classes = [];
    for (const tag of line.tags ?? []) {
      if (tag.startsWith("SFX_"))
      	lines.push({ command: "sound", input: tag });
      else if (tag.startsWith("BG_"))
      	lines.push({ command: "background", input: tag });
      else if (tag.startsWith("MUS_"))
      	lines.push({ command: "music", input: tag });
      else if (tag.endsWith("!"))
        classes.push(tag.replace("!", ""))
      else
        lines.push({ command: tag });
    }
    if (line.text || line.tags)
      lines.push({ text: line.text ?? "", classes });
    return lines;
  }
}}

Script
  = __ lines:ScriptLine |.., _ "\n"| __ { return convert(lines); }

ScriptLine
  = tags:(@Tag |.., " "| " - ")? text:TextLine? { return { tags, text } }

Tag
  = $[A-Za-z0-9_!]+

TextLine
  = $[^\n]+

_ = [ \t]*
__ = [ \t\r\n]*
`);
