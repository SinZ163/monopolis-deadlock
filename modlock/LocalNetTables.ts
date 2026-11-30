import CustomNetTables, { CustomNetTableDeclarations } from "./CustomNetTables";

export default class LocalNetTables<
TName extends keyof CustomNetTableDeclarations,
//K extends keyof CustomNetTableDeclarations[TName],
//T extends CustomNetTableDeclarations[TName]
> {
    private tableName: TName;
    private localCache: CustomNetTableDeclarations[TName];
    constructor(private net: CustomNetTables, tableName: TName) {
        this.tableName = tableName;
        this.localCache = {} as unknown as CustomNetTableDeclarations[TName];
    }
    public GetValue = <T extends keyof CustomNetTableDeclarations[TName]>(key: T): CustomNetTableDeclarations[TName][T] => {
        return this.localCache[key];
    }
    public GetAllValues = () => {
        return this.localCache;
    }
    public SetValue = <K extends keyof CustomNetTableDeclarations[TName]>(key: K, value: CustomNetTableDeclarations[TName][K]) => {
        this.localCache[key] = value;
        return this.net.SetTableValue(this.tableName, key, value);
    }
}
