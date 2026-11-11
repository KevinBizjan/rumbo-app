import { CLAVE_DE_SESION, CONTRASENA_INCORRECTA, USUARIOS } from '../datos.js';
import { expect, test } from '../apoyo/fixtures.js';

const ROLES = [USUARIOS.pasajero, USUARIOS.choferes[0], USUARIOS.operador, USUARIOS.administrador];

async function completarElFormulario(pagina, { email, clave }) {
  await pagina.getByRole('textbox', { name: 'Correo' }).fill(email);
  await pagina.getByPlaceholder('Contraseña', { exact: true }).fill(clave);
  await pagina.getByRole('button', { name: 'Entrar', exact: true }).click();
}

for (const usuario of ROLES) {
  test(`el ${usuario.rol} entra a su panel`, async ({ page }) => {
    await test.step('El usuario abre la página de inicio', async () => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Bienvenido' })).toBeVisible();
    });

    await test.step(`Escribe su correo y su contraseña y toca "Entrar"`, async () => {
      await completarElFormulario(page, usuario);
    });

    await test.step(`Llega al panel de ${usuario.rol}`, async () => {
      await expect(page).toHaveURL(new RegExp(`${usuario.ruta}$`));
      await expect(page.getByRole('heading', { name: usuario.titulo })).toBeVisible();
    });
  });
}

test('con la contraseña incorrecta se muestra el mensaje y no se entra', async ({ page }) => {
  await test.step('El usuario abre la página de inicio', async () => {
    await page.goto('/');
  });

  await test.step('Escribe una contraseña incorrecta y toca "Entrar"', async () => {
    await completarElFormulario(page, { email: USUARIOS.pasajero.email, clave: CONTRASENA_INCORRECTA });
  });

  await test.step('Ve el mensaje de error y sigue en la página de inicio', async () => {
    await expect(page.getByRole('alert')).toContainText('Email o contraseña incorrectos');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Bienvenido' })).toBeVisible();
    expect(await page.evaluate((clave) => sessionStorage.getItem(clave), CLAVE_DE_SESION)).toBeNull();
  });
});
