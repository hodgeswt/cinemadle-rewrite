import { LoginDto, SignUpErrorDto } from "./datamodel/dto.ts";
import { Api } from "$lib/api/api.ts";
import { type Result } from "$lib/business/funct/result.ts";

export async function logIn(email: string, password: string): Promise<Result<LoginDto, string>> {
    return await Api.logIn({
        email: email,
        password: password
    });
}

export async function signUp(email: string, password: string): Promise<Result<SignUpErrorDto | null, string>> {
    return await Api.signUp({
        "email": email,
        "password": password,
    });
}
