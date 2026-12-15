const HOST_VARIABLES = [
  ["PATH", "Path"],
  ["PATHEXT", "Pathext"],
  ["COMSPEC", "ComSpec"],
  ["SYSTEMROOT", "SystemRoot"],
  ["SYSTEMDRIVE", "SystemDrive"],
  ["WINDIR", "windir"],
  ["TEMP", "Temp"],
  ["TMP", "Tmp"],
  ["APPDATA", "Appdata"],
  ["PNPM_HOME", "PnpmHome"],
  ["LOCALAPPDATA", "Localappdata"],
  ["PROGRAMFILES", "ProgramFiles"],
  ["PROGRAMFILES(X86)", "ProgramFiles(x86)"],
  ["PROGRAMDATA", "ProgramData"],
  ["ALLUSERSPROFILE", "AllUsersProfile"],
  ["USERNAME", "UserName"],
  ["USERDOMAIN", "UserDomain"],
  ["OS", "Os"],
  ["PROCESSOR_ARCHITECTURE", "ProcessorArchitecture"],
  ["NUMBER_OF_PROCESSORS", "NumberOfProcessors"],
  ["COMPUTERNAME", "ComputerName"],
  ["CARGO_HOME", "CargoHome"],
  ["RUSTUP_HOME", "RustupHome"],
  ["RUSTUP_TOOLCHAIN", "RustupToolchain"],
  ["LANG", "Lang"],
  ["CI", "Ci"],
  ["GITHUB_PATH", "GithubPath"],
  ["CC_wasm32_unknown_unknown", "CC_wasm32-unknown-unknown"],
];

export function hostEnvironment(environment) {
  const held = {};
  for (const [stated, cased] of HOST_VARIABLES) {
    const value = environment[stated] ?? environment[cased];
    if (value === undefined) continue;
    held[stated] = value;
    held[cased] = value;
  }
  return Object.freeze({ ...environment, ...held });
}
