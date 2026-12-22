// 前端路由路径单一来源。

export const ROUTES = {
  HOME: '/',
  FOLDER: '/folder/:id',
  DASHBOARD: '/dashboard',
  DISCLOSURE: '/disclosure',
  ABOUT: '/about',
  LOGIN: '/login',
  REGISTER: '/register',
  DZHZ: '/dzhz',
  ADMIN: '/admin',
};

export const folderTarget = (folderId) => (folderId ? `/folder/${folderId}` : ROUTES.HOME);
