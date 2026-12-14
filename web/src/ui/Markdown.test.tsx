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
