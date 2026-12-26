// What an edit on the student's computer sees of her environment: a closed list. The rest may be keys of other programs, and the agent also reads what came from the
// Oficina. Nothing that changes how Node or another program loads its code (NODE_OPTIONS, PYTHONPATH, DYLD_*). Windows writes the names in any case.
const COMUNS = [
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TERM', 'TZ', 'LANG', 'LANGUAGE', 'TMPDIR', 'TMP', 'TEMP', '__CF_USER_TEXT_ENCODING', 'DEVELOPER_DIR',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'XDG_RUNTIME_DIR',
  // Windows: without these, programs do not even open.
  'SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'COMSPEC', 'PATHEXT', 'OS', 'USERPROFILE', 'USERNAME', 'USERDOMAIN', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'ALLUSERSPROFILE', 'PUBLIC',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'COMMONPROGRAMFILES', 'COMMONPROGRAMFILES(X86)', 'COMMONPROGRAMW6432', 'PSMODULEPATH', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'PROCESSOR_ARCHITEW6432', 'PROCESSOR_IDENTIFIER', 'COMPUTERNAME',
  // Networks of companies and schools.
  'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'NODE_USE_SYSTEM_CA', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE',
  // Where Node, npm, HyperFrames and the transcription keep what they downloaded.
  'NPM_CONFIG_CACHE', 'NPM_CONFIG_USERCONFIG', 'NPM_CONFIG_REGISTRY', 'NPM_CONFIG_PREFIX', 'NVM_DIR', 'VOLTA_HOME', 'HF_HOME', 'HF_HUB_CACHE', 'HUGGINGFACE_HUB_CACHE', 'TORCH_HOME', 'PUPPETEER_CACHE_DIR', 'PUPPETEER_EXECUTABLE_PATH',
  'PRODUCER_HEADLESS_SHELL_PATH', 'HYPERFRAMES_FFMPEG_PATH', 'HYPERFRAMES_FFPROBE_PATH', 'HYPERFRAMES_PYTHON', 'HYPERFRAMES_NO_TELEMETRY', 'PYTHONUTF8', 'PYTHONIOENCODING',
  'WHISPER_MODEL', 'EARSHOT_PY', 'PEXELS_API_KEY', 'PIXABAY_API_KEY', // the engine itself asks for these (motor/.../referencias)
];
// The login and the folder of each agent, only for the one that is used.
const DO_MOTOR = {
  claude: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_GIT_BASH_PATH', 'CLAUDE_CODE_TMPDIR'],
  codex: ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'CODEX_API_KEY', 'CODEX_HOME'],
  opencode: ['OPENCODE_CONFIG', 'OPENCODE_CONFIG_DIR'],
};

export function ambienteDaEdicao(base, motor) {
  const lista = new Set([...COMUNS, ...DO_MOTOR[motor]]);
  return Object.fromEntries(Object.entries(base).filter(([k]) => lista.has(k.toUpperCase()) || /^LC_[A-Z]+$/i.test(k)));
}
