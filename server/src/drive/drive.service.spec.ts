import { describe, expect, it } from 'vitest';
import { sharedDriveIdOf } from './drive.service.js';

describe('sharedDriveIdOf', () => {
  it('takes an id or a Drive link', () => {
    expect(sharedDriveIdOf('0ABCdefGhIjKlMnOpQ')).toBe('0ABCdefGhIjKlMnOpQ');
    expect(sharedDriveIdOf(' https://drive.google.com/drive/folders/0ABCdefGhIjKlMnOpQ ')).toBe('0ABCdefGhIjKlMnOpQ');
    expect(sharedDriveIdOf('https://drive.google.com/drive/u/1/folders/0ABC-def_GhIjK?usp=sharing')).toBe('0ABC-def_GhIjK');
  });
  it('refuses anything else', () => {
    expect(sharedDriveIdOf('short')).toBeNull();
    expect(sharedDriveIdOf('../../etc/passwd')).toBeNull();
    expect(sharedDriveIdOf('https://example.com/')).toBeNull();
  });
});
