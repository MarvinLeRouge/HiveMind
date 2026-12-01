import type { Template } from '../generated/prisma/client.js';
import type {
  CreateTemplateData,
  TemplateRepository,
  UpdateTemplateData,
} from '../repositories/template.repository.js';

/**
 * Business logic for templates.
 * Permission rules:
 * - System templates: create/update restricted to admin_platform (isAdmin)
 * - User templates: update/delete restricted to creator
 * - Listing: system + public + own templates
 */
export class TemplateService {
  constructor(private readonly repo: TemplateRepository) {}

  /**
   * Returns all templates visible to the requesting user.
   */
  async list(userId: string): Promise<Template[]> {
    return this.repo.findAllVisible(userId);
  }

  /**
   * Returns a single template by ID.
   * Throws 404 if not found.
   */
  async getById(id: string): Promise<Template> {
    const template = await this.repo.findById(id);
    if (!template) throw this.notFound();
    return template;
  }

  /**
   * Creates a user-owned template. Not a system template.
   */
  async createUserTemplate(
    userId: string,
    data: Omit<CreateTemplateData, 'createdBy' | 'isSystem'>,
  ): Promise<Template> {
    assertCoordsWithGcCode(data);
    return this.repo.create({ ...data, createdBy: userId, isSystem: false });
  }

  /**
   * Creates a system template. Restricted to platform admins.
   * Throws 403 if caller is not admin.
   */
  async createSystemTemplate(
    isAdmin: boolean,
    data: Omit<CreateTemplateData, 'createdBy' | 'isSystem'>,
  ): Promise<Template> {
    if (!isAdmin) throw this.forbidden();
    assertCoordsWithGcCode(data);
    return this.repo.create({ ...data, isSystem: true, isPublic: true });
  }

  /**
   * Updates a user-owned template. Restricted to the creator.
   * Throws 403 if caller is not the creator.
   * Throws 404 if template does not exist.
   */
  async updateUserTemplate(
    userId: string,
    id: string,
    data: UpdateTemplateData,
  ): Promise<Template> {
    const template = await this.repo.findById(id);
    if (!template) throw this.notFound();
    if (template.createdBy !== userId) throw this.forbidden();
    assertCoordsWithGcCode({ ...template, ...data });
    return this.repo.update(id, data);
  }

  /**
   * Updates a system template. Restricted to platform admins.
   * Throws 403 if caller is not admin.
   * Throws 404 if template does not exist.
   */
  async updateSystemTemplate(
    isAdmin: boolean,
    id: string,
    data: UpdateTemplateData,
  ): Promise<Template> {
    if (!isAdmin) throw this.forbidden();
    const template = await this.repo.findById(id);
    if (!template) throw this.notFound();
    assertCoordsWithGcCode({ ...template, ...data });
    return this.repo.update(id, data);
  }

  /**
   * Deletes a user-owned template.
   * Admins may delete any non-system template; regular users may only delete
   * templates they created.
   * Throws 403 if the caller lacks permission.
   * Throws 404 if the template does not exist.
   */
  async deleteUserTemplate(
    userId: string,
    isAdmin: boolean,
    id: string,
  ): Promise<void> {
    const template = await this.repo.findById(id);
    if (!template) throw this.notFound();
    if (template.isSystem) throw this.forbidden();
    if (!isAdmin && template.createdBy !== userId) throw this.forbidden();
    await this.repo.delete(id);
  }

  /**
   * Deletes a system template. Restricted to platform admins.
   * Throws 403 if caller is not admin.
   * Throws 404 if the template does not exist.
   */
  async deleteSystemTemplate(isAdmin: boolean, id: string): Promise<void> {
    if (!isAdmin) throw this.forbidden();
    const template = await this.repo.findById(id);
    if (!template) throw this.notFound();
    await this.repo.delete(id);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private notFound(): Error {
    return Object.assign(new Error('Template not found'), { statusCode: 404 });
  }

  private forbidden(): Error {
    return Object.assign(new Error('Forbidden'), { statusCode: 403 });
  }
}

/**
 * A template that enables GC codes must keep coordinates enabled: a geocache
 * always needs a position. Unset modes use the column defaults (GC code
 * disabled, coordinates optional). Throws 400 otherwise.
 */
function assertCoordsWithGcCode(modes: {
  gcCodeMode?: string;
  coordsMode?: string;
}): void {
  const gcCode = modes.gcCodeMode ?? 'disabled';
  const coords = modes.coordsMode ?? 'optional';
  if (gcCode !== 'disabled' && coords === 'disabled') {
    throw Object.assign(
      new Error('Coordinates cannot be disabled when the GC code is enabled'),
      { statusCode: 400 },
    );
  }
}
