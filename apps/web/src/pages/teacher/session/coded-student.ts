/** One child of the class with their personal code, as the class list gives it to the teacher. */
export type CodedStudent = {
  id: string;
  name: string;
  codeKind: 'pics' | 'digits';
  code: readonly string[];
};
