export interface PasswordRuleResult {
  id: string;
  label: string;
  passed: boolean;
}

const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  'password',
  'password123',
  'password1!',
  'qwerty123',
  'qwerty123!',
  'admin123',
  'admin@123',
  'abc12345',
  'deepsi123',
]);

export function evaluatePasswordRules(password: string): {
  rules: PasswordRuleResult[];
  score: number;
  isValid: boolean;
  firstError?: string;
} {
  const noSpaces = !/\s/.test(password);
  const minLen = password.length >= 8 && password.length <= 128;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);
  const notCommon = !COMMON_WEAK_PASSWORDS.has(password.toLowerCase());

  const rules: PasswordRuleResult[] = [
    { id: 'len', label: 'Tối thiểu 8 ký tự (không chứa khoảng trắng)', passed: minLen && noSpaces },
    { id: 'upper', label: 'Ít nhất 1 chữ in hoa (A-Z)', passed: hasUpper },
    { id: 'lower', label: 'Ít nhất 1 chữ thường (a-z)', passed: hasLower },
    { id: 'number', label: 'Ít nhất 1 chữ số (0-9)', passed: hasNumber },
    { id: 'special', label: 'Ít nhất 1 ký tự đặc biệt (!@#$%^&*)', passed: hasSpecial },
  ];

  const score = rules.filter((r) => r.passed).length;

  let firstError: string | undefined;
  if (!noSpaces) firstError = 'Mật khẩu không được chứa khoảng trắng.';
  else if (password.length < 8) firstError = 'Mật khẩu cần tối thiểu 8 ký tự.';
  else if (password.length > 128) firstError = 'Mật khẩu tối đa 128 ký tự.';
  else if (!hasUpper) firstError = 'Mật khẩu cần ít nhất 1 chữ in hoa (A-Z).';
  else if (!hasLower) firstError = 'Mật khẩu cần ít nhất 1 chữ thường (a-z).';
  else if (!hasNumber) firstError = 'Mật khẩu cần ít nhất 1 chữ số (0-9).';
  else if (!hasSpecial) firstError = 'Mật khẩu cần ít nhất 1 ký tự đặc biệt (vd: @, #, !, $).';
  else if (!notCommon) firstError = 'Mật khẩu này quá phổ biến. Vui lòng chọn mật khẩu mạnh hơn.';

  return {
    rules,
    score,
    isValid: !firstError,
    firstError,
  };
}
