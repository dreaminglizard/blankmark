import { parseArgs, booleanFlag, flag } from "./args";
import { execute } from "./commands";
import { failure, type CliErrorEnvelope, type CliEnvelope } from "./protocol";

const VERSION = "0.9.0";
type CliLocale = "ko" | "en";

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const json = booleanFlag(args, "json");
  const locale = resolveLocale(flag(args, "lang"));
  if (
    args.positionals.length === 0 ||
    booleanFlag(args, "help") ||
    args.positionals[0] === "help"
  ) {
    process.stdout.write(`${help(locale)}\n`);
    return;
  }
  if (booleanFlag(args, "version") || args.positionals[0] === "version") {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  try {
    const result = await execute(args);
    process.stdout.write(json ? `${JSON.stringify(result)}\n` : humanSuccess(result, locale));
  } catch (error) {
    const result = failure(error);
    process.exitCode = result.exitCode;
    process.stderr.write(
      json
        ? `${JSON.stringify(result.envelope)}\n`
        : humanFailure(result.envelope, locale),
    );
  }
}

function resolveLocale(requested?: string): CliLocale {
  if (requested === "ko" || requested === "en") return requested;
  const system = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
  return system.startsWith("ko") ? "ko" : "en";
}

function humanSuccess(result: CliEnvelope, locale: CliLocale): string {
  const heading = result.applied
    ? locale === "ko"
      ? "변경을 적용했습니다."
      : "Change applied."
    : locale === "ko"
      ? "미리보기 또는 검사 결과입니다."
      : "Preview or inspection result.";
  return `${heading}\n${JSON.stringify(result.data, null, 2)}\n`;
}

function humanFailure(result: CliErrorEnvelope, locale: CliLocale): string {
  if (locale === "en") return `Blankmark error [${result.error.code}]: ${result.error.message}\n`;
  const messages: Record<string, string> = {
    "invalid-arguments": "명령 인수를 확인하세요.",
    "vault-not-registered": "먼저 이 볼트를 Blankmark CLI에 등록하세요.",
    "vault-not-found": "볼트 폴더를 찾지 못했습니다.",
    "file-not-found": "대상 파일이나 내용을 찾지 못했습니다.",
    "path-outside-vault": "볼트 밖의 경로에는 접근할 수 없습니다.",
    "path-not-allowed": "숨김·설정 영역은 편집할 수 없습니다.",
    "not-markdown": "Markdown 파일만 편집할 수 있습니다.",
    "invalid-utf8": "UTF-8 Markdown 파일이 아닙니다.",
    "content-conflict": "검사 후 노트가 바뀌어 작업을 중단했습니다.",
    "state-conflict": "검사 후 빈칸 모드 상태가 바뀌었습니다.",
    "unsafe-context": "이 문맥에는 안전하게 빈칸을 표시할 수 없습니다.",
    "marker-not-found": "지정한 빈칸 표시를 찾지 못했습니다.",
    "ambiguous-text": "같은 내용이 여러 번 있어 위치를 지정해야 합니다.",
    "invalid-state": "Blankmark 상태 데이터가 올바르지 않습니다.",
    "install-conflict": "기존 에이전트 설정과 충돌해 설치를 중단했습니다.",
    "internal-error": "예상하지 못한 오류가 발생했습니다.",
  };
  return `Blankmark 오류 [${result.error.code}]: ${messages[result.error.code] ?? result.error.message}\n`;
}

function help(locale: CliLocale): string {
  if (locale === "ko") {
    return `Blankmark CLI ${VERSION}

사용법:
  blankmark vault add --vault <경로> [--apply]
  blankmark doctor --vault <경로> [--json]
  blankmark inspect --vault <경로> --file <노트.md> [--json]
  blankmark audit --vault <경로> [--path <폴더>] [--json]
  blankmark mark --vault <경로> --file <노트.md> --kind <형식> (--text <내용> | --from <오프셋> [--to <오프셋>]) [--apply --expect-sha256 <해시>]
  blankmark unmark --vault <경로> --file <노트.md> --marker-id <ID> [--apply --expect-sha256 <해시>]
  blankmark state get|on|off|toggle --vault <경로> --file <노트.md> [--apply --expect-state on|off]
  blankmark agent install|uninstall --vault <경로> [--apply]

변경 명령은 기본적으로 미리보기만 표시합니다. 실제 적용에는 --apply와 예상 해시 또는 상태가 필요합니다.`;
  }
  return `Blankmark CLI ${VERSION}

Usage:
  blankmark vault add --vault <path> [--apply]
  blankmark doctor --vault <path> [--json]
  blankmark inspect --vault <path> --file <note.md> [--json]
  blankmark audit --vault <path> [--path <folder>] [--json]
  blankmark mark --vault <path> --file <note.md> --kind <kind> (--text <text> | --from <offset> [--to <offset>]) [--apply --expect-sha256 <hash>]
  blankmark unmark --vault <path> --file <note.md> --marker-id <id> [--apply --expect-sha256 <hash>]
  blankmark state get|on|off|toggle --vault <path> --file <note.md> [--apply --expect-state on|off]
  blankmark agent install|uninstall --vault <path> [--apply]

Mutation commands preview by default. Applying a change requires --apply and the expected hash or state.`;
}

await main();
