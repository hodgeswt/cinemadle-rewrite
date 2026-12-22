import { DataType } from "$lib/business/typing/datatype.ts";

export class PossibleMediaDomain {
    @DataType('number', { isMap: true, isSelf: true })
    self!: Record<string, number>;
}

export class CardDomain {
    @DataType('string')
    color!: string;

    @DataType('string')
    title!: string;

    @DataType('string', { isList: true })
    data!: string[];

    @DataType('number')
    direction!: number;

    @DataType('string', { isMap: true, isMapList: true })
    modifiers!: Map<string, string[]>
};

export class GuessDomain {
    @DataType('string')
    title!: string;

    @DataType(CardDomain, { isList: true })
    cards!: CardDomain[];

    @DataType('boolean')
    win!: boolean;
}

export enum FeatureFlags {
}

export type CustomGameCreateDomain = {
    id: number;
}

export class CustomGameDomain {
    @DataType('string')
    id!: string;

    @DataType('number')
    targetMovieId!: number;
}
