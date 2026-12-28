// Applies decorators the way compiled TypeScript does, so fixtures need no build.
exports.decorate = (target, ...decorators) => (Reflect.decorate(decorators, target), target);
exports.method = (cls, name, ...decorators) =>
  Reflect.decorate(
    decorators,
    cls.prototype,
    name,
    Object.getOwnPropertyDescriptor(cls.prototype, name),
  );
exports.property = (cls, name, type, ...decorators) => {
  Reflect.defineMetadata('design:type', type, cls.prototype, name);
  Reflect.decorate(decorators, cls.prototype, name, undefined);
};
/** Constructor parameters: `[type, ...decorators]` each. */
exports.params = (cls, ...params) => {
  Reflect.defineMetadata(
    'design:paramtypes',
    params.map(([type]) => type),
    cls,
  );
  params.forEach(([, ...decorators], index) => decorators.forEach((d) => d(cls, undefined, index)));
};
