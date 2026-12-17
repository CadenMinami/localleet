import { render } from '@testing-library/preact';
import { Markdown } from './Markdown';

test('numbered lines become an ordered list and * or - lines a bullet list', () => {
  const { container } = render(<Markdown text={'Plan:\n\n1. Sort it\n2. Walk two pointers\n\n* one\n- two'} />);
  expect([...container.querySelectorAll('ol li')].map((li) => li.textContent)).toEqual(['Sort it', 'Walk two pointers']);
  expect([...container.querySelectorAll('ul li')].map((li) => li.textContent)).toEqual(['one', 'two']);
});

test('a list right under a sentence without a blank line still becomes a list', () => {
  const { container } = render(<Markdown text={'Steps:\n1. a\n2. b'} />);
  expect(container.querySelector('p')?.textContent).toBe('Steps:');
  expect(container.querySelectorAll('ol li')).toHaveLength(2);
});

test('html in the text is shown as text, never as markup', () => {
  const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> and `code`'} />);
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('code')?.textContent).toBe('code');
});

test('Markdown renders a fenced block as pre', () => {
  const { container } = render(<Markdown text={'Steps:\n```\nfor each n:\n    check seen\n```'} />);
  const pre = container.querySelector('pre.code-block');
  expect(pre?.textContent).toBe('for each n:\n    check seen');
  expect(container.textContent).not.toContain('`');
  expect(container.querySelector('p')?.textContent).toBe('Steps:');
});

test('Markdown escapes html inside a fenced block', () => {
  const { container } = render(<Markdown text={'```\nif <b>bold</b>:\n```'} />);
  expect(container.querySelector('b')).toBeNull();
  expect(container.querySelector('pre.code-block')?.textContent).toBe('if <b>bold</b>:');
});

test('a fenced block with a language tag drops the tag and keeps blank lines inside', () => {
  const { container } = render(<Markdown text={'```text\n1. start\n\n2. end\n```\nAfter.'} />);
  expect(container.querySelector('pre.code-block')?.textContent).toBe('1. start\n\n2. end');
  expect(container.querySelector('ol')).toBeNull();
  expect(container.querySelector('p')?.textContent).toBe('After.');
});

test('an unclosed fence (still streaming) shows what has arrived as a block', () => {
  const { container } = render(<Markdown text={'```\nfor each n:'} />);
  expect(container.querySelector('pre.code-block')?.textContent).toBe('for each n:');
});
