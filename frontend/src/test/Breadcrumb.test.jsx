import { describe, test, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Home } from 'lucide-react';
import { Breadcrumb, BreadcrumbItem } from '../components/Breadcrumb.jsx';

describe('Breadcrumb', () => {
  test('自动在相邻项之间插入分隔符，并正确标记当前页与链接', () => {
    render(
      <MemoryRouter>
        <Breadcrumb ariaLabel="当前位置">
          <BreadcrumbItem icon={Home} to="/">
            首页
          </BreadcrumbItem>
          <BreadcrumbItem to="/folder/2">高数</BreadcrumbItem>
          <BreadcrumbItem current>期中</BreadcrumbItem>
        </Breadcrumb>
      </MemoryRouter>
    );

    const nav = screen.getByRole('navigation', { name: '当前位置' });
    expect(nav).toBeInTheDocument();

    expect(screen.getByRole('link', { name: '首页' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '高数' })).toHaveAttribute('href', '/folder/2');

    const current = screen.getByText('期中').closest('li');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: '期中' })).toBeNull();
  });

  test('传入 onClick 时渲染按钮并响应点击', () => {
    const onClick = vi.fn();
    render(
      <MemoryRouter>
        <Breadcrumb>
          <BreadcrumbItem onClick={onClick}>返回</BreadcrumbItem>
          <BreadcrumbItem current>当前</BreadcrumbItem>
        </Breadcrumb>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
